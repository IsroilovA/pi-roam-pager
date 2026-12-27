// The agents' `notify` tool.
import { agentTool, described, obj, opt, str } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { AgentNotifications, PiPath } from "../own.ts";
import { ToolsKind } from "./agent-message-switch.ts";

export function notifyTool() {
	return defineTool({
		name: agentTool(ToolsKind.name, "notify"),
		description:
			"Sends a notification to the devices of the people who may see this session. Use it when someone asked to be " +
			"told, or when something they are waiting for is done. Not for every step, and not to say that you " +
			"finished or need an answer: they are told that anyway. Someone looking at this session gets none. It " +
			"doesn't tell you whether a device got it, so don't say that it did.",
		parameters: obj({
			title: described(str({ min: 1, max: 200 }), "What happened, in a few words."),
			message: described(str({ min: 1, max: 1000 }), "The rest, in a sentence or two."),
			open: opt(
				described(
					PiPath,
					"The page a tap opens, a path in this Pi such as /at/w/<workspace>. Omit for this session.",
				),
			),
		}),
		structuredOutputSchema: obj({}),
		// A subagent reports to the main agent, which knows what people wait for.
		scope: "main",
		execute: async (said, _api, context) => {
			await chord(async (ctx) => (await ctx.get(AgentNotifications, {})).notify(said, ctx), context);
			return answered({});
		},
	});
}
