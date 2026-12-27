// Serves a place's switches, and reads the ones in effect.
import {
	type Ctx,
	type FacetHost,
	idOf,
	invalid,
	type PiRoamPrincipal,
	ThingsList,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { type NotificationType, NotificationTypes } from "../contract.server.ts";
import { pagerPlugin } from "../plugin.ts";
import { Changed, isOn, SettingsKind, switched } from "./place-settings.ts";

const Switches = pagerPlugin.thingValue(SettingsKind, "switches", { version: 1, schema: Changed, empty: {} });

export function servePlaceSettings(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, SettingsKind, {
		values: [Switches],
		implement: ({ thing, self }) => {
			const switches = Switches.at(self, thing);
			const types = self.registry(NotificationTypes);
			return {
				changed: () => switches.value,
				switchType: async ({ type, on }, ctx) => {
					const known = types.value.get(type)?.value;
					if (known === undefined) throw invalid("args", `pager: there is no type of notification ${type}`);
					let changed: Changed = {};
					await switches.update((before) => {
						changed = switched(before, known, on);
						return changed;
					}, ctx);
					return changed;
				},
			};
		},
		making: async ({ thing, input }, ctx) => {
			await Switches.start(thing, input.changed, ctx);
		},
	});
}

/**
 * Whether `type` is on at `place`: the nearest switches at or above it decide, as Pi's Settings show them. None are in
 * effect where someone disabled the ones from above: nobody is notified there.
 */
export async function isOnAt(type: NotificationType, place: WorkspaceId, ctx: Ctx): Promise<boolean> {
	const things = await ctx.get(ThingsList, { workspace: place, kind: SettingsKind.name, from: "" });
	// The list is sent only while followed: one look, then let go.
	const listed = await things.list.watch(ctx);
	const nearest = listed.value.rows.findLast((row) => !row.hidden);
	await listed.stop();
	const thing = nearest === undefined ? undefined : idOf(SettingsKind, nearest);
	if (thing === undefined) return false;
	const settings = withTicks(await ctx.get(SettingsKind.contract, { workspace: place, thing }), "read");
	return settings !== undefined && isOn(type, settings.changed.value);
}
