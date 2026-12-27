// The plugin on a session's agents: their `notify` tool while its switch is on, and the tools for its settings.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { switchedTools, switchesTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { placeSettingsTools } from "./core/place-settings-tools.ts";
import { TOOLS, ToolsKind } from "./types/agent-message-switch.ts";
import { notifyTool } from "./types/agent-message-tool.ts";

const DESCRIPTION = "Pager: tell people who are away from Pi something they are waiting for.";

export default defineFacet((_host, self) => {
	switchedTools(self, ToolsKind, [notifyTool()]);
	switchesTools(self, ToolsKind, { description: DESCRIPTION, names: TOOLS, seed: "Pager" });
	placeSettingsTools(self);
});
