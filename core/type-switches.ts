// A person's own switches, one per type of notification. They keep only what differs from the types' own defaults, so a
// changed default reaches everyone who never chose.
import { bool, map, type Static } from "@earendil-works/pi-roam/v1";
import { pagerPlugin } from "../plugin.ts";

/** The types switched differently from their default, by name. */
const Changed = map(bool());
export type Changed = Static<typeof Changed>;

export const TypeSwitches = pagerPlugin.preference<Changed>("types", { version: 1, schema: Changed, default: {} });

/** A type of notification, as far as its switch goes. */
export type Type = { readonly name: string; readonly on: boolean };

export const isOn = ({ name, on }: Type, changed: Changed): boolean => changed[name] ?? on;

/** `changed` with `type` switched. */
export function switched(changed: Changed, { name, on: byDefault }: Type, on: boolean): Changed {
	const { [name]: _, ...rest } = changed;
	return on === byDefault ? rest : { ...rest, [name]: on };
}
