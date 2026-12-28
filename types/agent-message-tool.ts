// The agents' `notify` tool.
import { agentTool, arr, described, obj, opt, PersonId, str } from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { AgentNotifications, PiPath } from "../own.ts";
import { ToolsKind } from "./agent-message-switch.ts";

export function notifyTool() {
	return defineTool({
		name: agentTool(ToolsKind.name, "notify"),
		description:
			"Sends a notification to a person's devices: the last person who wrote in this session, or the ones you name. " +
			"Use it when someone asked to be told, or, on a schedule, when there is something they would want to know. Not " +
			"to say that you finished, failed or need an answer: they hear of that without you, as far as they want to. " +
			"Someone looking at this session gets none. It doesn't tell you whether a device got it, so don't say that it " +
			"did.",
		parameters: obj({
			title: described(str({ min: 1, max: 200 }), "What happened, in a few words."),
			message: described(str({ min: 1, max: 1000 }), "The rest, in a sentence or two."),
			to: opt(
				described(
					arr(PersonId, { min: 1, max: 100 }),
					"The people to tell, by the ids in their <sender> blocks. Omit for the last person who wrote.",
				),
			),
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
		execute: async (said, api, context) => {
			const conversation = conversationKey(api.conversationId);
			await chord(
				async (ctx) => (await ctx.get(AgentNotifications, {})).notify({ ...said, conversation }, ctx),
				context,
			);
			return answered({});
		},
	});
}
