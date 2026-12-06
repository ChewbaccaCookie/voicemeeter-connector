import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import { resolve } from "node:path";
import starlightTypeDoc, { typeDocSidebarGroup } from "starlight-typedoc";
import { sourceRoot } from "./source.ts";

const site = "https://chewbaccacookie.github.io";
const base = "/voicemeeter-connector";
const mixerPreview = new URL(`${base}/walkthrough/voicemeeter-banana.png`, site).href;

export default defineConfig({
    site,
    base,
    integrations: [
        starlight({
            title: "Voicemeeter Connector",
            description: "Control Voicemeeter, Banana, and Potato from Node.js on Windows.",
            head: [
                { tag: "meta", attrs: { property: "og:image", content: mixerPreview } },
                { tag: "meta", attrs: { property: "og:image:alt", content: "Voicemeeter Banana mixer interface" } },
                { tag: "meta", attrs: { name: "twitter:image", content: mixerPreview } },
                { tag: "meta", attrs: { name: "twitter:image:alt", content: "Voicemeeter Banana mixer interface" } },
            ],
            social: [
                { icon: "github", label: "GitHub", href: "https://github.com/ChewbaccaCookie/voicemeeter-connector" },
                { icon: "npm", label: "Voicemeeter Connector on npm", href: "https://www.npmjs.com/package/voicemeeter-connector" },
            ],
            components: { Hero: "./src/components/HomeHero.astro", Footer: "./src/components/DocsFooter.astro" },
            editLink: { baseUrl: "https://github.com/ChewbaccaCookie/voicemeeter-connector/edit/main/website/" },
            customCss: ["./src/styles.css"],
            plugins: [
                starlightTypeDoc({
                    entryPoints: [resolve(sourceRoot, "lib/src/index.ts").replaceAll("\\", "/")],
                    tsconfig: resolve(sourceRoot, "lib/tsconfig.json"),
                    typeDoc: { readme: "./api-overview.md" },
                    sidebar: { label: "API reference", collapsed: true },
                }),
            ],
            sidebar: [
                { label: "Quickstart", slug: "quickstart" },
                { label: "Mixer playground", slug: "playground" },
                { label: "Examples", slug: "examples" },
                { label: "Troubleshooting", slug: "troubleshooting" },
                typeDocSidebarGroup,
                { label: "Voicemeeter resources", slug: "voicemeeter" },
                { label: "Release notes", link: "https://github.com/ChewbaccaCookie/voicemeeter-connector/releases" },
            ],
        }),
    ],
});
