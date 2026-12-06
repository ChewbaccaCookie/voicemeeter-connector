import { IKoffiRegisteredCallback } from "koffi";

import { AudioCallbackCommands } from "../lib/constants";

export type VoiceMeeterTypes = "voicemeeter" | "voicemeeterBanana" | "voicemeeterPotato" | undefined;

export interface VMLibrary {
    VBVMR_Login: any;
    VBVMR_Logout: any;
    VBVMR_RunVoicemeeter: (voicemeeterType: any) => number;
    VBVMR_IsParametersDirty: any;
    VBVMR_GetLevel: any;
    VBVMR_GetParameterFloat: any;
    VBVMR_GetParameterStringA: any;
    VBVMR_SetParameters: any;
    VBVMR_Output_GetDeviceNumber: any;
    VBVMR_Output_GetDeviceDescA: any;
    VBVMR_Input_GetDeviceNumber: any;
    VBVMR_Input_GetDeviceDescA: any;
    VBVMR_GetVoicemeeterType: any;
    VBVMR_GetVoicemeeterVersion: (versionPtr: any) => number;
    VBVMR_MacroButton_IsDirty: any;
    VBVMR_MacroButton_GetStatus: any;
    VBVMR_MacroButton_SetStatus: any;
    VBVMR_AudioCallbackRegister: any;
    VBVMR_AudioCallbackStart: any;
    VBVMR_AudioCallbackStop: any;
    VBVMR_AudioCallbackUnregister: any;
}

export interface Device {
    name: string;
    hardwareId: string;
    type: number;
}

/**
Handles a Voicemeeter stream event.

@param error - Error from event decoding or automatic stream restart, or `null` on success.
@param event - Decoded event, when available. Use `event.command` to determine the payload type.
*/
export type AudioCallbackFunction = (error: Error | null, event?: AudioCallbackEvent) => void;

export interface VBVMR_T_AUDIOINFO {
    samplerate: number;
    nbSamplePerFrame: number;
}

/**
Stream format reported when the callback starts, stops, or receives a format change.
*/
export interface AudioCallbackInfo {
    /**
    Sample rate in hertz.
    */
    sampleRate: number;
    /**
    Number of samples per channel in one frame.
    */
    samplesPerFrame: number;
}

export interface VBVMR_T_AUDIOBUFFER {
    audiobuffer_sr: number;
    audiobuffer_nbs: number;
    audiobuffer_nbi: number;
    audiobuffer_nbo: number;
    audiobuffer_r: Float32Array[];
    audiobuffer_w: Float32Array[];
}

export interface AudioCallbackState {
    pointer: IKoffiRegisteredCallback | null;
    awaitUnregister: Array<() => void>;
    ended: boolean;
}

/**
One frame of audio samples backed by Voicemeeter's native buffers.
Use the channel views synchronously inside the callback and copy any samples needed afterward.
*/
export interface AudioCallbackBuffer {
    /**
    Sample rate in hertz.
    */
    sampleRate: number;
    /**
    Number of samples in each channel's buffer.
    */
    samplesPerFrame: number;
    inputChannelCount: number;
    outputChannelCount: number;
    /**
    Read buffer for each input channel. In main mode, strip channels come first, followed by bus channels.
    */
    inputChannels: Float32Array[];
    /**
    Write buffer for each output channel. Write the samples to send back to Voicemeeter.
    For passthrough, copy the corresponding input samples into these buffers.
    */
    outputChannels: Float32Array[];
}

export interface BaseAudioCallbackEvent {
    /**
    Native user context received with the callback event.
    */
    lpUser: Buffer | null;
    nnn: number;
}

export interface AudioCallbackInfoEvent extends BaseAudioCallbackEvent {
    command: AudioCallbackCommands.STARTING | AudioCallbackCommands.CHANGE | AudioCallbackCommands.ENDING;
    data: AudioCallbackInfo;
}

export interface AudioCallbackBufferEvent extends BaseAudioCallbackEvent {
    command: AudioCallbackCommands.BUFFER_IN | AudioCallbackCommands.BUFFER_OUT | AudioCallbackCommands.BUFFER_MAIN;
    data: AudioCallbackBuffer;
}

/**
A lifecycle or buffer event whose `command` determines the shape of `data`.
*/
export type AudioCallbackEvent = AudioCallbackInfoEvent | AudioCallbackBufferEvent;
