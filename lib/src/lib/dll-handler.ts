import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const uninstallKey = String.raw`HKLM\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\VB:Voicemeeter {17359A74-1236-5467}`;

const DLLHandler = {
    /**
    Finds the Voicemeeter installation directory using the uninstaller path in the Windows registry.

    @returns A promise that resolves to the absolute directory path. It rejects if the registry query fails,
    the uninstaller path is invalid, or the Windows lookup is unavailable.
    */
    getDLLPath: async (): Promise<string> => {
        const windowsDirectory = process.env.SystemRoot ?? process.env.windir;
        if (!windowsDirectory || process.platform !== "win32") {
            throw new Error("The Voicemeeter DLL lookup requires Windows.");
        }

        const reg = path.win32.join(windowsDirectory, "System32", "reg.exe");
        const { stdout } = await execFileAsync(reg, ["query", uninstallKey, "/v", "UninstallString"], {
            windowsHide: true,
        });
        const command = /^[ \t]*UninstallString[ \t]+REG_(?:EXPAND_)?SZ[ \t]+(.+)$/im.exec(stdout)?.[1]?.trim();
        const executable = command && /^(?:"([^"]+)"|(.+?\.exe)(?:\s|$))/i.exec(command);
        const uninstaller = executable && (executable[1] ?? executable[2]);
        if (!uninstaller || !path.win32.isAbsolute(uninstaller)) {
            throw new Error("Voicemeeter's registry entry does not contain an absolute uninstaller path.");
        }

        return path.win32.dirname(uninstaller);
    },
};

export default DLLHandler;
