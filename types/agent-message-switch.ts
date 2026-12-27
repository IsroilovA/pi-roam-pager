// The switch for the agents' `notify` tool, a thing: on in the whole Pi once the plugin is installed, off where a place
// turns it off.
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { pagerPlugin } from "../plugin.ts";

export const TOOLS = ["notify"] as const;

export const ToolsKind = pagerPlugin.thing("tools", toolSwitches(TOOLS, "Pager"));
