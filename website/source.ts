import { readFileSync } from "node:fs";
import path from "node:path";

import { z } from "astro/zod";

export const sourceRoot = path.resolve(process.env.DOCS_SOURCE_DIR ?? "..");

const releaseSchema = z.object({ version: z.string(), engines: z.object({ node: z.string() }) });
const manifest = readFileSync(path.join(sourceRoot, "lib/package.json"), "utf8");
export const { version, engines } = releaseSchema.parse(JSON.parse(manifest));
