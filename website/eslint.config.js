import config from "@chewbaccacookie/eslint-config/typescript";
import astro from "eslint-plugin-astro";

export default [
    { ignores: [".astro/", "dist/", "src/content/docs/api/"] },
    ...config,
    ...astro.configs.recommended,
    {
        files: ["**/*.{mjs,ts,astro}"],
        languageOptions: {
            parserOptions: { tsconfigRootDir: import.meta.dirname },
        },
    },
    {
        files: ["src/quickstart.mjs"],
        rules: { "no-console": "off" },
    },
];
