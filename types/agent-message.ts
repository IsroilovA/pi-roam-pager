// An agent has something to say: what its `notify` tool (`agent-message-tool.ts`) reaches on the server.
import { allow, constant, deny, type FacetHost, invalid, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { type NotificationType, Pager } from "../contract.server.ts";
import { AgentNotifications } from "../own.ts";
import { pagerPlugin } from "../plugin.ts";
import { TOOLS, ToolsKind } from "./agent-message-switch.ts";
import { lastPerson } from "./conversation.ts";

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
			const runtime = self.registry(ServerRuntime);
			return {
				notify: async ({ conversation, to, ...said }, ctx) => {
					// As the server: an agent's own call reaches no conversation.
					const last = () => runtime.value.host.root((as) => lastPerson({ session, conversation }, as), ctx);
					const people = to ?? [await last()].filter((person) => person !== undefined);
					if (people.length === 0)
						throw invalid("args", "pager: no person wrote in this session. Tell whoever asked you instead.");
					return pager.notify(
						{ ...said, type: AgentMessage.name, people, about: { kind: "session", session } },
						ctx,
					);
				},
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
