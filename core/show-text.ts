// A person's choice whether their notifications say more than who and what kind.
import { bool } from "@earendil-works/pi-roam/v1";
import { pagerPlugin } from "../plugin.ts";

export const ShowText = pagerPlugin.preference("show-text", { version: 1, schema: bool(), default: true });
