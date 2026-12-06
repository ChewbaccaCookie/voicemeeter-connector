import typescript from "@rollup/plugin-typescript";

export default {
    input: "src/index.ts",
    external: ["koffi", "node:child_process", "node:path", "node:util"],
    onwarn: (warning, warn) => {
        // The UMD entry point also requires Node.js and the native Windows DLL.
        if (warning.code !== "MISSING_NODE_BUILTINS") {
            warn(warning);
        }
    },
    output: [
        { file: "dist/index.js", format: "cjs", sourcemap: true },
        { file: "dist/index.module.js", format: "es", sourcemap: true },
        { file: "dist/index.modern.mjs", format: "es", sourcemap: true },
        {
            file: "dist/index.umd.js",
            format: "umd",
            name: "voicemeeterConnector",
            globals: { koffi: "koffi", "node:child_process": "childProcess", "node:path": "path", "node:util": "util" },
            sourcemap: true,
        },
    ],
    plugins: [typescript()],
};
