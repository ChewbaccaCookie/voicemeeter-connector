import type { GetStaticPaths } from "astro";

const types = "/api/voicemeeter-connector/namespaces/types";
const redirects = {
    "classes/Voicemeeter.html": "/api/classes/voicemeeter/",
    "interfaces/types.Device.html": `${types}/interfaces/device/`,
    "interfaces/types.VMLibrary.html": `${types}/interfaces/vmlibrary/`,
    "modules.html": "/api/readme/",
    "modules/types.html": `${types}/readme/`,
};
const movedSymbols: Record<string, Record<string, string>> = {
    "modules.html": {
        busproperties: "/api/variables/busproperties/",
        interfacetypes: "/api/variables/interfacetypes/",
        macrobuttonmodes: "/api/variables/macrobuttonmodes/",
        stripproperties: "/api/variables/stripproperties/",
    },
    "modules/types.html": { voicemeetertypes: `${types}/type-aliases/voicemeetertypes/` },
};

export const getStaticPaths = (() =>
    Object.entries(redirects).map(([legacy, path]) => ({
        params: { legacy },
        props: { path, symbols: movedSymbols[legacy] ?? {} },
    }))) satisfies GetStaticPaths;

export const GET = ({ props, site }: { site: URL; props: { path: string; symbols: Record<string, string> } }) => {
    const base = import.meta.env.BASE_URL.replace(/\/$/, "");
    const target = base + props.path;
    return new Response(
        `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><link rel="canonical" href="${new URL(target, site).href}"><title>Voicemeeter Connector API reference</title></head>
<body>
<p>Continue to the <a id="target" href="${target}">API reference</a>.</p>
<script>
const target = document.getElementById("target");
const anchor = location.hash.toLowerCase().replace(/^#_/, "#");
const symbols = ${JSON.stringify(props.symbols)};
const symbol = anchor.slice(1);
location.replace(Object.hasOwn(symbols, symbol) ? ${JSON.stringify(base)} + symbols[symbol] : target.href + anchor);
</script>
</body>
</html>`,
        { headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
};
