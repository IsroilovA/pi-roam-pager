// The agents' tools for a place's switches: `make`, `config` and `switch`, as Pi's other settings have them.
import {
	agentTool,
	arr,
	bool,
	type Ctx,
	type FacetSelf,
	type IdOf,
	obj,
	opt,
	str,
	until,
	Workspace,
	WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	getThingWith,
	inEffectAt,
	MAKER_NOTE,
	makeAsAgents,
	type SessionObjects,
	thingTools,
	WORKSPACE_FROM,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { TypeList, TypeName } from "../own.ts";
import { type Changed, isOn, SettingsKind } from "./place-settings.ts";

const SettingsId = str<IdOf<typeof SettingsKind>>();
const FROM = `\`thing\` from ${agentTool(Workspace.name, "things")} or a make's answer`;
const Types = obj({ types: arr(obj({ type: str(), on: bool() })) });

export function placeSettingsTools(self: FacetSelf): void {
	thingTools(self, SettingsKind, {
		description:
			"Pager's notifications: which types of notifications people get about a place and what is below it. The same " +
			"for everyone there.",
		tools: ({ here }) => [make(here), config(), switchOne()],
	});
}

/** Every type and whether it is on by `changed`. */
async function shown(changed: Changed, ctx: Ctx) {
	const types = await until((await ctx.get(TypeList, {})).types, () => true, ctx);
	return { types: types.map((type) => ({ type: type.name, on: isOn(type, changed) })) };
}

function make(here: SessionObjects["here"]) {
	return defineTool({
		name: "make",
		description:
			`Makes notification switches in your session, or in a place (${WORKSPACE_FROM}; one place holds one: if one ` +
			`lives there, switch it instead), starting from those in effect there. Answers \`{ thing }\`. ${MAKER_NOTE}`,
		parameters: obj({ workspace: opt(WorkspaceId) }),
		structuredOutputSchema: obj({ thing: SettingsId }),
		execute: async ({ workspace }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const above = withTicks(await inEffectAt(here, workspace, SettingsKind, ctx), "read");
					const input = { changed: above?.changed.value ?? {} };
					return {
						thing: await makeAsAgents(here, workspace, SettingsKind, { name: "Notifications", input }, ctx),
					};
				}, context),
			),
	});
}

function config() {
	return defineTool({
		name: "config",
		description: `Reads which types of notifications are on (${FROM}).`,
		parameters: obj({ thing: SettingsId }),
		structuredOutputSchema: Types,
		replay: "safe",
		execute: async ({ thing }, _api, context) =>
			answered(
				await chord(
					async (ctx) => shown((await getThingWith(SettingsKind, thing, "read", ctx)).changed.value, ctx),
					context,
				),
			),
	});
}

function switchOne() {
	return defineTool({
		name: "switch",
		description:
			`Switches one \`type\` of notification on (\`on: true\`) or off, where you may edit (${FROM}); the others stay. ` +
			"Answers every type as it is now.",
		parameters: obj({ thing: SettingsId, type: TypeName, on: bool() }),
		structuredOutputSchema: Types,
		execute: async ({ thing, type, on }, _api, context) =>
			answered(
				await chord(
					async (ctx) =>
						shown(
							await (await getThingWith(SettingsKind, thing, "edit", ctx)).switchType({ type, on }, ctx),
							ctx,
						),
					context,
				),
			),
	});
}
