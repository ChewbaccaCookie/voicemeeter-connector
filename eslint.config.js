import config from "@chewbaccacookie/eslint-config/typescript";

export default [
    { ignores: ["website/**"] },
    ...config,
    {
        files: ["lib/rollup.config.mjs", "lib/tests/entrypoints.test.mjs"],
        languageOptions: {
            parserOptions: {
                projectService: false,
            },
        },
        rules: {
            "@typescript-eslint/no-floating-promises": "off",
        },
    },
    {
        files: ["examples/**/*"],
        rules: {
            "no-console": "off",
            "unicorn/name-replacements": "off",
            "unicorn/no-process-exit": "off",
            "unicorn/no-top-level-assignment-in-function": "off",
            "unicorn/prefer-array-from-map": "off",
            "unicorn/prefer-await": "off",
            "unicorn/prefer-early-return": "off",
        },
    },
    {
        files: ["lib/src/lib/voicemeeter-connector.ts"],
        rules: {
            "unicorn/consistent-class-member-order": "off",
            "unicorn/name-replacements": "off",
            "unicorn/no-asterisk-prefix-in-documentation-comments": "off",
            "unicorn/no-top-level-assignment-in-function": "off",
            "unicorn/no-useless-template-literals": "off",
            "unicorn/prefer-await": "off",
            "unicorn/prefer-type-literal-last": "off",
            "unicorn/prefer-unicode-code-point-escapes": "off",
        },
    },
    {
        rules: {
            "unicorn/number-literal-case": "off",
        },
    },
    {
        languageOptions: {
            globals: {
                NodeJS: "readonly",
            },
            parserOptions: {
                tsconfigRootDir: import.meta.dirname,
            },
        },
    },
];
