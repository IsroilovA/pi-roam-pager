// An agent has something to say: what its `notify` tool (`agent-message-tool.ts`) reaches on the server.
import { allow, constant, deny, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { type NotificationType, Pager } from "../contract.server.ts";
import { AgentNotifications } from "../own.ts";
import { pagerPlugin } from "../plugin.ts";
import { TOOLS, ToolsKind } from "./agent-message-switch.ts";

export const AgentMessage: NotificationType = {
	name: pagerPlugin.id("agent-message"),
	title: "Sent you a message",
	description: "When you asked to be notified.",
	on: true,
};

const Switches = pagerPlugin.thingValue(ToolsKind, "tool-switches", switchesValue(TOOLS));

export function serveAgentMessage(host: FacetHost<PiRoamPrincipal>): void {
	serveToolSwitches(host, ToolsKind, TOOLS, Switches);
	host.serve(
		AgentNotifications,
		(_params, _principal, { session }, self) => {
			const pager = self.get(Pager, {});
			return {
				notify: (said, ctx) =>
					pager.notify({ type: AgentMessage.name, audience: { kind: "session", session }, ...said }, ctx),
			};
		},
		{
			admit: (_params, principal) =>
				constant(
					principal.kind === "worker"
						? allow({ session: principal.session })
						: deny("pager: only a session's agents"),
				),
		},
	);
}
