import { version } from "../../source.ts";

export const GET = () => Response.json({ version });
