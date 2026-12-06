/* eslint-disable no-control-regex */
import koffi, { type TypeObject } from "koffi";

import {
    AudioCallbackBuffer,
    AudioCallbackEvent,
    AudioCallbackFunction,
    AudioCallbackInfo,
    AudioCallbackState,
    Device,
    VBVMR_T_AUDIOBUFFER,
    VBVMR_T_AUDIOINFO,
    VMLibrary,
    VoiceMeeterTypes,
} from "../types/voicemeeter-types";
import {
    AudioBufferStruct,
    AudioCallbackCommands,
    AudioCallbackModes,
    AudioInfoStruct,
    BusProperties,
    InitialAudioCallbackState,
    MacroButtonModes,
    StripProperties,
} from "./constants";
import DLLHandler from "./dll-handler";

/**
 * @ignore
 */
let libVM: VMLibrary;
/**
 * @ignore
 */
let audioCallbackProtoPointer: TypeObject;
/**
 * @ignore
 */
let instance: Voicemeeter;

/**
 * Controls a local Voicemeeter mixer through the Windows Remote API.
 * Await {@link Voicemeeter.init}, then call {@link Voicemeeter.connect} before using the mixer controls.
 *
 * @example
 * ```ts
 * import { StripProperties, Voicemeeter } from "voicemeeter-connector";
 *
 * const vm = await Voicemeeter.init();
 * vm.connect();
 * try {
 *     await vm.setStripParameter(0, StripProperties.Gain, -10);
 * } finally {
 *     vm.disconnect();
 * }
 * ```
 */
export default class Voicemeeter {
    /**
     * Finds the installed Voicemeeter Remote API and loads its 64-bit DLL.
     *
     * @returns A promise that resolves to the shared connector instance. It rejects if the DLL cannot be located or loaded.
     */
    static init = async (): Promise<Voicemeeter> => {
        const dllPath = await DLLHandler.getDLLPath();

        return new Promise((resolve: (instance: Voicemeeter) => any) => {
            if (!instance) {
                instance = new Voicemeeter();
            }
            const lib = koffi.load(`${dllPath}/VoicemeeterRemote64.dll`);

            libVM = {
                VBVMR_Login: lib.func("long __stdcall VBVMR_Login(void)"),
                VBVMR_Logout: lib.func("long __stdcall VBVMR_Logout(void)"),
                VBVMR_RunVoicemeeter: lib.func("long __stdcall VBVMR_RunVoicemeeter(long mode)"),
                VBVMR_IsParametersDirty: lib.func("long __stdcall VBVMR_IsParametersDirty(void)"),
                VBVMR_GetLevel: lib.func("long __stdcall VBVMR_GetLevel(long type, long channel, _Out_ float* value)"),
                VBVMR_GetParameterFloat: lib.func("long __stdcall VBVMR_GetParameterFloat(const char* param, _Out_ float* value)"),
                VBVMR_GetParameterStringA: lib.func("long __stdcall VBVMR_GetParameterStringA(const char* param, _Out_ char* value)"),
                VBVMR_SetParameters: lib.func("long __stdcall VBVMR_SetParameters(const char* param)"),
                VBVMR_Output_GetDeviceNumber: lib.func("long __stdcall VBVMR_Output_GetDeviceNumber(void)"),
                VBVMR_Output_GetDeviceDescA: lib.func(
                    "long __stdcall VBVMR_Output_GetDeviceDescA(long index, _Out_ long* type, _Out_ char* name, _Out_ char* hardwareId)"
                ),
                VBVMR_Input_GetDeviceNumber: lib.func("long __stdcall VBVMR_Input_GetDeviceNumber(void)"),
                VBVMR_Input_GetDeviceDescA: lib.func(
                    "long __stdcall VBVMR_Input_GetDeviceDescA(long index, long* type, char* name, char* hardwareId)"
                ),
                VBVMR_GetVoicemeeterType: lib.func("long __stdcall VBVMR_GetVoicemeeterType(_Out_ long* type)"),
                VBVMR_GetVoicemeeterVersion: lib.func("long __stdcall VBVMR_GetVoicemeeterVersion(_Out_ long* version)"),
                VBVMR_MacroButton_IsDirty: lib.func("long __stdcall VBVMR_MacroButton_IsDirty(void)"),
                VBVMR_MacroButton_GetStatus: lib.func(
                    "long __stdcall VBVMR_MacroButton_GetStatus(long nuLogicalButton, _Out_ float* pValue, long bitmode)"
                ),
                VBVMR_MacroButton_SetStatus: lib.func(
                    "long __stdcall VBVMR_MacroButton_SetStatus(long nuLogicalButton, float fValue, long bitmode)"
                ),
                VBVMR_AudioCallbackRegister: lib.func(
                    "long __stdcall VBVMR_AudioCallbackRegister(long mode, void* audioCallback, void* lpUser, char* szClientName)"
                ),
                VBVMR_AudioCallbackStart: lib.func("long __stdcall VBVMR_AudioCallbackStart(void)"),
                VBVMR_AudioCallbackStop: lib.func("long __stdcall VBVMR_AudioCallbackStop(void)"),
                VBVMR_AudioCallbackUnregister: lib.func("long __stdcall VBVMR_AudioCallbackUnregister(void* audioCallback)"),
            };

            audioCallbackProtoPointer = koffi.pointer(
                koffi.proto("long __stdcall AudioCallback(void* lpUser, long nCommand, void* lpData, long nnn)")
            );

            instance.isInitialised = true;
            resolve(instance);
        });
    };

    private isInitialised = false;
    private isConnected = false;
    private outputDevices: Device[] = [];
    private inputDevices: Device[] = [];
    private version = "";
    private type: VoiceMeeterTypes;
    private eventPool = [] as Array<() => void>;
    private stringParameters = ["Label", "FadeTo", "FadeBy", "AppGain", "AppMute", "name", "ip"];
    private timerInterval: NodeJS.Timeout | undefined;
    private audioCallbackStates: Record<AudioCallbackModes, AudioCallbackState> = {
        [AudioCallbackModes.MAIN]: { ...InitialAudioCallbackState },
        [AudioCallbackModes.INPUT]: { ...InitialAudioCallbackState },
        [AudioCallbackModes.OUTPUT]: { ...InitialAudioCallbackState },
    };
    private awaitAudioCallbackEvents: { start: Array<() => void>; stop: Array<() => void> } = {
        start: [],
        stop: [],
    };

    /**
     * Logs in to the Remote API and starts polling for mixer and macro button changes.
     *
     * @returns A result with `success: true`, a message, and a code. Code `0` means Voicemeeter was running at login
     * or the connector was already connected. Code `1` means login succeeded while the app was closed.
     * @throws {Error} If initialization is incomplete, login fails, or the running app's edition or version cannot be read.
     */
    public connect = (): { success: boolean; message: string; code: number } | never => {
        if (!this.isInitialised) {
            throw new Error("Await the initialisation before connect");
        }
        if (this.isConnected) {
            // If already connected, still return success status instead of throwing
            return { success: true, message: "Already connected.", code: 0 };
        }

        const loginResult = libVM.VBVMR_Login();

        switch (loginResult) {
            case 0: {
                // Complete success, Voicemeeter is running
                this.isConnected = true;
                this.type = this.getVoicemeeterType();
                this.version = this.getVoicemeeterVersion();
                this.timerInterval = setInterval(this.checkPropertyChange, 10);
                return { success: true, message: "Successfully connected to VoiceMeeter (VM Running).", code: 0 };
            }
            case 1: {
                // Connected successfully but Voicemeeter application is not running
                // Pipe is established, can wait for VM to start
                this.isConnected = true;
                this.type = undefined;
                this.version = "Unknown";
                this.timerInterval = setInterval(this.checkPropertyChange, 10);
                return { success: true, message: "Connected to VoiceMeeter API (VM App Not Running).", code: 1 };
            }
            case -1: {
                // Failed to get client (unexpected error) - throw error
                this.isConnected = false;
                throw new Error("VoiceMeeter connection failed: Unable to get client (Unexpected error -1).");
            }
            case -2: {
                // Unexpected login (logout should have been executed first) - throw error
                this.isConnected = false;
                throw new Error("VoiceMeeter connection failed: Unexpected login (Expected logout first -2).");
            }
            default: {
                // Unknown return value - throw error
                this.isConnected = false;
                throw new Error(`VoiceMeeter connection failed with unknown error code: ${loginResult}.`);
            }
        }
    };

    /**
     * The cached output devices from the last {@link Voicemeeter.updateDeviceList} call. The list starts empty.
     */
    public get $outputDevices(): Device[] {
        return this.outputDevices;
    }

    /**
     * The cached input devices from the last {@link Voicemeeter.updateDeviceList} call. The list starts empty.
     */
    public get $inputDevices(): Device[] {
        return this.inputDevices;
    }

    /**
     * The app version captured at login as a four-part dotted string. The initial value is an empty string.
     * A login while the app is closed sets it to `"Unknown"`.
     */
    public get $version(): string {
        return this.version;
    }

    /**
     * The Voicemeeter edition captured at login, or `undefined` before login or when the app is closed at login.
     */
    public get $type(): VoiceMeeterTypes {
        return this.type;
    }

    /**
     * Logs out of the Remote API and stops polling for changes. Also requests audio callback cleanup.
     * For awaited cleanup, call {@link Voicemeeter.unregisterAllAudioCallbacks} before disconnecting.
     *
     * @throws {Error} If the connector is disconnected or logout fails.
     */
    public disconnect = () => {
        if (!this.isConnected) {
            throw new Error("Not connected ");
        }
        try {
            this.unregisterAllAudioCallbacks().catch(() => {});
            if (libVM.VBVMR_Logout() === 0) {
                clearInterval(this.timerInterval);
                this.isConnected = false;
                return;
            }
            throw new Error("Disconnect failed");
        } catch {
            throw new Error("Disconnect failed");
        }
    };

    /**
     * Refreshes the device lists exposed by {@link Voicemeeter.$inputDevices} and {@link Voicemeeter.$outputDevices}.
     *
     * @throws {Error} If the connector is disconnected.
     */
    public updateDeviceList = () => {
        if (!this.isConnected) {
            throw new Error("Not connected ");
        }
        this.outputDevices = [];
        this.inputDevices = [];
        const outputDeviceNumber = libVM.VBVMR_Output_GetDeviceNumber();
        for (let i = 0; i < outputDeviceNumber; i++) {
            const hardwareIdPtr = Buffer.alloc(256);
            const namePtr = Buffer.alloc(256);
            const typePtr = [0];

            libVM.VBVMR_Output_GetDeviceDescA(i, typePtr, namePtr, hardwareIdPtr);
            this.outputDevices.push({
                name: namePtr.toString().replaceAll(/\u0000+$/g, ""),
                hardwareId: hardwareIdPtr.toString().replaceAll(/\u0000+$/g, ""),
                type: typePtr[0],
            });
        }

        const inputDeviceNumber = libVM.VBVMR_Input_GetDeviceNumber();
        for (let i = 0; i < inputDeviceNumber; i++) {
            const hardwareIdPtr = Buffer.alloc(256);
            const namePtr = Buffer.alloc(256);
            const typePtr = [0];

            libVM.VBVMR_Input_GetDeviceDescA(i, typePtr, namePtr, hardwareIdPtr);
            this.inputDevices.push({
                name: namePtr.toString().replaceAll(/\u0000+$/g, ""),
                hardwareId: hardwareIdPtr.toString().replaceAll(/\u0000+$/g, ""),
                type: typePtr[0],
            });
        }
    };

    /**
     * Polls the Remote API for changes to mixer parameters.
     *
     * @returns The native status code. `1` indicates a change, `0` indicates no change, and negative values indicate errors.
     */
    public isParametersDirty = () => {
        return libVM.VBVMR_IsParametersDirty();
    };

    /**
     * Reads a parameter from an output bus.
     *
     * @param index - Zero-based bus index.
     * @param property - The {@link BusProperties} member to read.
     * @returns A number for a numeric parameter or a string for a text parameter such as `Label`.
     * @throws {Error} If the connector is disconnected.
     */
    public getBusParameter = (index: number, property: BusProperties) => {
        return this.getParameter("Bus", index, property);
    };

    /**
     * Reads a parameter from an input strip.
     *
     * @param index - Zero-based strip index.
     * @param property - The {@link StripProperties} member to read.
     * @returns A number for a numeric parameter or a string for a text parameter such as `Label`.
     * @throws {Error} If the connector is disconnected.
     */
    public getStripParameter = (index: number, property: StripProperties) => {
        return this.getParameter("Strip", index, property);
    };

    /**
     * Submits an input strip assignment to the Remote API.
     *
     * @param index - Zero-based strip index.
     * @param property - The {@link StripProperties} member to set.
     * @param value - Value in Voicemeeter script syntax, such as `-10` for gain or `'"Mic"'` for a label.
     * @returns The promise from {@link Voicemeeter.setOption}, which resolves after a 200 ms delay.
     * @throws {Error} If the connector is disconnected.
     */
    public setStripParameter = (index: number, property: StripProperties, value: any) => {
        return this.setParameter("Strip", index, property, value);
    };

    /**
     * Submits an output bus assignment to the Remote API.
     *
     * @param index - Zero-based bus index.
     * @param property - The {@link BusProperties} member to set.
     * @param value - Value in Voicemeeter script syntax, such as `-5` for gain or `'"Speakers"'` for a label.
     * @returns The promise from {@link Voicemeeter.setOption}, which resolves after a 200 ms delay.
     * @throws {Error} If the connector is disconnected.
     */
    public setBusParameter = (index: number, property: BusProperties, value: any) => {
        return this.setParameter("Bus", index, property, value);
    };

    /**
     * Registers a listener for mixer parameter and macro button changes.
     *
     * @param fn - Callback invoked without arguments when either change check reports an update during polling.
     */
    public attachChangeEvent = (fn: () => any) => {
        this.eventPool.push(fn);
    };
    /**
     * Reads a parameter by its full Remote API name.
     *
     * @param parameterName - Parameter name such as `Strip[0].Gain` or `vban.Enable`.
     * @returns A numeric or string value. If the native call leaves the result buffer untouched, the value is `0`
     * for numeric parameters or an empty string for text parameters.
     * @throws {Error} If the connector is disconnected.
     */
    public getOption = (parameterName: string) => {
        if (!this.isConnected) {
            throw new Error("Not correct connected ");
        }
        // Some parameters return string values and require some post-processing, this checks for those parameters
        if (this.stringParameters.some((str) => parameterName.includes(str))) {
            const strPtr = Buffer.alloc(512);
            libVM.VBVMR_GetParameterStringA(parameterName, strPtr);
            return strPtr.toString().replaceAll(/\u0000+$/g, "");
        }
        const valuePtr = [0];
        libVM.VBVMR_GetParameterFloat(parameterName, valuePtr);
        return valuePtr[0];
    };
    /**
     * Sends a Voicemeeter parameter script to the Remote API.
     *
     * @param option - One or more semicolon-terminated assignments, such as `Strip[0].Mute=1;Bus[0].Gain=-5;`.
     * @returns A promise that resolves with `undefined` after a 200 ms delay. The delay runs independently of when
     * Voicemeeter applies the assignments.
     */
    public setOption = (option: string) => {
        const script = Buffer.alloc(option.length + 1);
        script.fill(0).write(option);
        libVM.VBVMR_SetParameters(script);
        return new Promise((resolve) => {
            setTimeout(resolve, 200);
        });
    };

    /**
     * Polls the Remote API for changes to macro button status.
     *
     * @returns The native status code. `1` indicates a change, `0` indicates no change, and negative values indicate errors.
     */
    public isMacroButtonDirty = () => {
        return libVM.VBVMR_MacroButton_IsDirty();
    };

    /**
     * Reads a macro button's status.
     *
     * @param buttonIndex - Zero-based macro button index.
     * @param bitmode - The {@link MacroButtonModes} member that selects which status to read. Defaults to `DEFAULT`.
     * @returns The current numeric value for the selected mode.
     * @throws {Error} If the Remote API reports a read failure.
     */
    public getMacroButtonStatus = (buttonIndex: number, bitmode: number = MacroButtonModes.DEFAULT): number => {
        const valuePtr = [0];
        const result = libVM.VBVMR_MacroButton_GetStatus(buttonIndex, valuePtr, bitmode);
        if (result === 0) {
            return valuePtr[0];
        }
        throw new Error(`Failed to get macro button ${buttonIndex} status`);
    };

    /**
     * Updates a macro button's status.
     *
     * @param buttonIndex - Zero-based macro button index.
     * @param value - Numeric value for the selected mode. In default mode, `1` presses the button and `0` releases it.
     * @param bitmode - The {@link MacroButtonModes} member that selects which status to update. Defaults to `DEFAULT`.
     * @throws {Error} If the Remote API reports a write failure.
     */
    public setMacroButtonStatus = (buttonIndex: number, value: number, bitmode: number = MacroButtonModes.DEFAULT): void => {
        const result = libVM.VBVMR_MacroButton_SetStatus(buttonIndex, value, bitmode);
        if (result !== 0) {
            throw new Error(`Failed to set macro button ${buttonIndex} status`);
        }
    };

    /**
     * Number of strip audio channels by Voicemeeter edition. In a main audio callback, this count gives the offset
     * of the first bus channel in the input buffer.
     */
    public static inputChannelCountMap: Record<Exclude<VoiceMeeterTypes, undefined>, number> = {
        voicemeeter: 12,
        voicemeeterBanana: 22,
        voicemeeterPotato: 34,
    };

    /**
     * Number of bus audio channels by Voicemeeter edition.
     */
    public static outputChannelCountMap: Record<Exclude<VoiceMeeterTypes, undefined>, number> = {
        voicemeeter: 16,
        voicemeeterBanana: 40,
        voicemeeterPotato: 64,
    };

    /**
     * Registers a real-time audio processor for one stream. Call {@link Voicemeeter.startAudioCallback} to start delivery.
     *
     * @param mode - The {@link AudioCallbackModes} member for the input insert, output insert, or main stream.
     * @param clientName - Application name for the DLL's 64-byte buffer. Use up to 63 ASCII characters to leave room for the terminator.
     * @param callback - Receives stream lifecycle events and audio buffers.
     * @param [config] - Optional callback settings.
     * @param [config.lpUser] - Context buffer exposed as `event.lpUser`. The event carries `null` by default.
     * @param [config.restartOnChangedStream=true] - Attempt to restart delivery after a stream change.
     * @throws {Error} If the mode already has a callback or native registration fails.
     * @see {@link https://download.vb-audio.com/Download_CABLE/VoicemeeterRemoteAPI.pdf | Voicemeeter Remote API callback documentation}
     */
    public registerAudioCallback = (
        mode: AudioCallbackModes,
        clientName: string,
        callback: AudioCallbackFunction,
        config?: {
            lpUser?: Buffer;
            restartOnChangedStream?: boolean;
        }
    ): void => {
        if (this.audioCallbackStates[mode].pointer !== null) {
            throw new Error(`Audio callback for "${mode}" is already registered.`);
        }

        const lpUser = config?.lpUser ?? null;
        this.audioCallbackStates[mode].pointer = koffi.register(
            (_userPointer: bigint | null, nCommand: number, lpData: unknown, nnn: number): number => {
                let audioCallbackEvent: AudioCallbackEvent | undefined;

                try {
                    switch (nCommand) {
                        case AudioCallbackCommands.STARTING: {
                            this.audioCallbackStates[mode].ended = false;
                            audioCallbackEvent = { lpUser, nnn, command: nCommand, data: this.convertToAudioCallbackInfo(lpData) };
                            this.resolveAudioCallbackEvent("start");
                            break;
                        }
                        case AudioCallbackCommands.ENDING: {
                            this.audioCallbackStates[mode].ended = true;
                            audioCallbackEvent = { lpUser, nnn, command: nCommand, data: this.convertToAudioCallbackInfo(lpData) };
                            this.resolveAudioCallbackEvent("stop");
                            break;
                        }
                        case AudioCallbackCommands.CHANGE: {
                            audioCallbackEvent = { lpUser, nnn, command: nCommand, data: this.convertToAudioCallbackInfo(lpData) };
                            /*
                                CHANGE occurs when the main audio stream, sample rate or buffer size has changed.
                                the audio callback is stopped by voicemeeter when this happens,
                                See: https://github.com/vburel2018/Voicemeeter-SDK/blob/3be2c1c36563afbd6df3da8436406c77d2cc1f10/example0/vmr_client.c#L718
                                This is just an exact copy of the implentation there.
                            */
                            if (config?.restartOnChangedStream ?? true) {
                                setTimeout(() => {
                                    this.startAudioCallback().catch((unknownError) => {
                                        const error = this.convertToErrorObject(unknownError);
                                        error.message = "Failed to restart callback after changed stream: " + error.message;
                                        callback(error, audioCallbackEvent);
                                    });
                                }, 50);
                            }
                            break;
                        }
                        case AudioCallbackCommands.BUFFER_IN:
                        case AudioCallbackCommands.BUFFER_OUT:
                        case AudioCallbackCommands.BUFFER_MAIN: {
                            audioCallbackEvent = { lpUser, nnn, command: nCommand, data: this.convertToAudioCallbackBuffer(lpData) };
                            break;
                        }
                        default: {
                            return 0;
                        }
                    }

                    // If the stream has stopped, check if any unregisters are scheduled to resolve their promises
                    if (
                        nCommand === AudioCallbackCommands.ENDING &&
                        this.audioCallbackStates[mode].awaitUnregister.length > 0 &&
                        this.audioCallbackStates[mode].pointer !== null
                    ) {
                        koffi.unregister(this.audioCallbackStates[mode].pointer);
                        this.audioCallbackStates[mode].pointer = null;
                        while (this.audioCallbackStates[mode].awaitUnregister.length > 0) {
                            const resolve = this.audioCallbackStates[mode].awaitUnregister.shift();
                            if (resolve !== undefined) {
                                resolve();
                            }
                        }
                    }
                } catch (unknownError: unknown) {
                    const error = this.convertToErrorObject(unknownError);
                    callback(error, audioCallbackEvent);
                    return 0;
                }
                callback(null, audioCallbackEvent);
                return 0;
            },
            audioCallbackProtoPointer
        );

        const clientNamePtr = Buffer.alloc(64);
        clientNamePtr.write(clientName);

        const result = libVM.VBVMR_AudioCallbackRegister(mode, this.audioCallbackStates[mode].pointer, lpUser, clientNamePtr);

        switch (result) {
            case 0: {
                return;
            }
            case -1: {
                throw new Error("Failed to register audio callback");
            }
            // VoicemeeterRemote.h says this case should have result = 1, but in reality this appears to be -2
            case -2: {
                const outClientName = clientNamePtr.toString().replaceAll(/\u0000+$/g, "");
                throw new Error(`Audio callback already registered by: ${outClientName}`);
            }
            default: {
                throw new Error(`Unexpected result registering audio callback: ${result}`);
            }
        }
    };

    /**
     * Starts audio delivery to the registered callbacks.
     *
     * @returns A promise that resolves on the first `STARTING` event and rejects with an `Error` if the start request fails.
     */
    public startAudioCallback = (): Promise<void> => {
        return new Promise((resolve, reject) => {
            const result = libVM.VBVMR_AudioCallbackStart();
            if (result === 0) {
                this.awaitAudioCallbackEvents.start.push(() => resolve());
                return;
            }

            let errorReason: string;
            switch (result) {
                case -1: {
                    errorReason = "Failed to start audio callback";
                    break;
                }
                case -2: {
                    errorReason = "No audio callback registered";
                    break;
                }
                default: {
                    errorReason = `Unexpected result starting audio callback ${result}`;
                }
            }
            reject(new Error(errorReason));
        });
    };

    /**
     * Stops audio delivery. The callbacks stay registered for a later start.
     *
     * @returns A promise that resolves on the first `ENDING` event. A native failure rejects with a string describing the failure.
     */
    public stopAudioCallback = (): Promise<void> => {
        return new Promise((resolve, reject) => {
            const result = libVM.VBVMR_AudioCallbackStop();
            if (result === 0) {
                this.awaitAudioCallbackEvents.stop.push(() => resolve());
                return;
            }

            let errorReason: string;
            switch (result) {
                case -1: {
                    errorReason = "Failed to stop audio callback";
                    break;
                }
                case -2: {
                    errorReason = "No audio callback registered";
                    break;
                }
                default: {
                    errorReason = `Unexpected result stopping audio callback: ${result}`;
                    break;
                }
            }
            reject(errorReason);
        });
    };

    /**
     * Unregisters the callback for one mode. Voicemeeter stops the callback as part of unregistering it.
     *
     * @param mode - The {@link AudioCallbackModes} member whose callback should be removed.
     * @returns A promise that resolves once the callback is unregistered, waiting for its `ENDING` event if it is active.
     * It rejects with an `Error` if the mode has no registered callback or the native unregister request fails.
     */
    public unregisterAudioCallback = (mode: AudioCallbackModes): Promise<void> => {
        return new Promise((resolve, reject) => {
            if (this.audioCallbackStates[mode].pointer === null) {
                reject(new Error(`No audio callback registered for "${mode}"`));
                return;
            }

            const result = libVM.VBVMR_AudioCallbackUnregister(this.audioCallbackStates[mode].pointer);
            switch (result) {
                case 0: {
                    // It is not safe to unregister when the callback hasn't ended, wait for ENDING first
                    if (this.audioCallbackStates[mode].ended) {
                        koffi.unregister(this.audioCallbackStates[mode].pointer);
                        this.audioCallbackStates[mode].pointer = null;
                        resolve();
                    } else {
                        // Wait for ENDING first
                        this.audioCallbackStates[mode].awaitUnregister.push(() => resolve());
                    }
                    return;
                }
                case -1: {
                    reject(new Error("Failed to unregister audio callback"));
                    break;
                }
                case -2: {
                    // -2 means the callback has already been unregistered, this case shouldn't occur
                    this.audioCallbackStates[mode].pointer = null;
                    resolve();
                    break;
                }
                default: {
                    reject(new Error(`Unexpected result unregistering audio callback ${result}`));
                }
            }
        });
    };

    /**
     * Unregisters the callbacks for all registered modes.
     *
     * @returns A promise that resolves to one `undefined` entry per removed callback, or an empty array when none are registered.
     * It rejects if any unregister request fails.
     */
    public unregisterAllAudioCallbacks = (): Promise<void[]> => {
        const promises: Array<Promise<void>> = [];
        for (const [mode, state] of Object.entries(this.audioCallbackStates)) {
            if (state.pointer === null) {
                continue;
            }
            promises.push(this.unregisterAudioCallback(<AudioCallbackModes>(<unknown>mode)));
        }
        return Promise.all(promises);
    };

    /**
     * Resolves the promises waiting for a stream lifecycle event.
     *
     * @param type - The queue to drain for the received event.
     */
    private resolveAudioCallbackEvent(type: "start" | "stop"): void {
        while (this.awaitAudioCallbackEvents[type].length > 0) {
            const resolve = this.awaitAudioCallbackEvents[type].shift();
            if (resolve !== undefined) {
                resolve();
            }
        }
    }

    /**
     * Decodes the stream format from a lifecycle event.
     *
     * @param lpData - Pointer to the native stream info struct.
     */
    private convertToAudioCallbackInfo = (lpData: unknown): AudioCallbackInfo => {
        const rawData = koffi.decode(lpData, AudioInfoStruct) as VBVMR_T_AUDIOINFO;
        return {
            sampleRate: rawData.samplerate,
            samplesPerFrame: rawData.nbSamplePerFrame,
        };
    };

    /**
     * Decodes the frame metadata and creates views over the native channel buffers.
     *
     * @param lpData - Pointer to the native audio buffer struct.
     */
    private convertToAudioCallbackBuffer = (lpData: unknown): AudioCallbackBuffer => {
        const rawData = koffi.decode(lpData, AudioBufferStruct) as VBVMR_T_AUDIOBUFFER;
        const data: AudioCallbackBuffer = {
            sampleRate: rawData.audiobuffer_sr,
            samplesPerFrame: rawData.audiobuffer_nbs,
            inputChannelCount: rawData.audiobuffer_nbi,
            outputChannelCount: rawData.audiobuffer_nbo,
            inputChannels: [],
            outputChannels: [],
        };

        for (let i = 0; i < rawData.audiobuffer_nbi; i++) {
            data.inputChannels.push(new Float32Array(koffi.view(rawData.audiobuffer_r[i], rawData.audiobuffer_nbs * 4)));
        }
        for (let i = 0; i < rawData.audiobuffer_nbo; i++) {
            data.outputChannels.push(new Float32Array(koffi.view(rawData.audiobuffer_w[i], rawData.audiobuffer_nbs * 4)));
        }
        return data;
    };

    /**
     * Normalizes a caught value to the error type expected by the audio callback.
     *
     * @param unknownError - Value thrown or rejected during callback handling.
     * @returns The original `Error` or a new one with a message derived from the value.
     */
    private convertToErrorObject = (unknownError: unknown): Error => {
        if (unknownError instanceof Error) {
            return unknownError;
        }
        if (typeof unknownError === "string") {
            return new Error(unknownError);
        }
        return new Error(`Unknown error: ${String(unknownError)}`);
    };

    /**
     * Polls both change flags and notifies each listener once if either reports a change.
     */
    private checkPropertyChange = () => {
        let hasChanges = false;

        if (this.isParametersDirty() === 1) {
            hasChanges = true;
        }

        if (this.isMacroButtonDirty() === 1) {
            hasChanges = true;
        }

        if (hasChanges) {
            for (const eventListener of this.eventPool) {
                eventListener();
            }
        }
    };

    /**
     * Maps the running mixer's native edition code to a connector edition name.
     *
     * @throws {Error} If the edition cannot be read or the code is unrecognized.
     */
    private getVoicemeeterType = (): VoiceMeeterTypes => {
        const typePtr = [0];
        if (libVM.VBVMR_GetVoicemeeterType(typePtr) !== 0) {
            throw new Error("running failed");
        }

        switch (typePtr[0]) {
            case 1: {
                // Voicemeeter
                return "voicemeeter";
            }
            case 2: {
                // Voicemeeter Banana
                return "voicemeeterBanana";
            }
            case 3: {
                // Voicemeeter Potato
                return "voicemeeterPotato";
            }
            default: {
                throw new Error("Voicemeeter seems not to be installed");
            }
        }
    };

    /**
     * Decodes the running mixer's packed version number into four dotted components.
     *
     * @throws {Error} If the Remote API cannot read the version.
     */
    private getVoicemeeterVersion = () => {
        const versionPtr = [0];
        if (libVM.VBVMR_GetVoicemeeterVersion(versionPtr) !== 0) {
            throw new Error("running failed");
        }
        // For info on this see: https://github.com/mirror/equalizerapo/blob/53d885f7f1a097b457e17a5206b7d60f647877a8/VoicemeeterClient/VoicemeeterRemote.h#L122-L135
        const version =
            `${(versionPtr[0] & 0xff_00_00_00) >> 24}` +
            `.${(versionPtr[0] & 0x00_ff_00_00) >> 16}` +
            `.${(versionPtr[0] & 0x00_00_ff_00) >> 8}` +
            `.${versionPtr[0] & 0x00_00_00_ff}`;
        return version;
    };

    /**
     * Builds a fully qualified mixer parameter name and reads its value.
     *
     * @param selector - Mixer object addressed by the parameter.
     * @param index - Zero-based index of the strip or bus.
     * @param property - Parameter to read on that object.
     */
    private getParameter = (selector: "Strip" | "Bus", index: number, property: StripProperties | BusProperties) => {
        const parameterName = `${selector}[${index}].${property}`;
        return this.getOption(parameterName);
    };

    /**
     * Builds and submits a script assignment for a mixer parameter.
     *
     * @param selector - Mixer object addressed by the parameter.
     * @param index - Zero-based index of the strip or bus.
     * @param property - Parameter to set on that object.
     * @param value - Value interpolated directly into the assignment.
     */
    private setParameter = (
        selector: "Strip" | "Bus",
        index: number,
        property: StripProperties | BusProperties,
        value: any
    ): Promise<any> => {
        if (!this.isConnected) {
            throw new Error("Not connected ");
        }
        const scriptString = `${selector}[${index}].${property}=${value};`;
        return this.setOption(scriptString);
    };
    /**
     * Reads the current meter level for a single audio channel.
     *
     * @param type - Meter position. `0` is pre-fader input, `1` is post-fader input, `2` is post-mute input, and `3` is bus output.
     * @param channel - Zero-based audio channel index within the selected input or output channels.
     * @returns The level reported by the Remote API, or `0` if the native call leaves the result untouched.
     */
    public getLevel = (type: 0 | 1 | 2 | 3, channel: number) => {
        const levelPtr = [0];
        libVM.VBVMR_GetLevel(type, channel, levelPtr);
        return levelPtr[0];
    };
}
