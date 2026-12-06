import { execFileSync } from "node:child_process";

import { expect, test } from "vitest";

test.each([
    ["CommonJS", "commonjs", 'const { StripProperties, Voicemeeter } = require("voicemeeter-connector");'],
    ["ES module", "module", 'import { StripProperties, Voicemeeter } from "voicemeeter-connector";'],
    ["modern bundle", "module", 'import { StripProperties, Voicemeeter } from "./lib/dist/index.modern.mjs";'],
])("%s loads with the native Koffi dependency", (_, moduleType, loadPackage) => {
    const output = execFileSync(
        process.execPath,
        [`--input-type=${moduleType}`, "--eval", `${loadPackage}\nconsole.log(typeof Voicemeeter.init, StripProperties.Gain);`],
        { encoding: "utf8" }
    );

    expect(output.trim()).toBe("function Gain");
});
