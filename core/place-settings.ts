// The switches of a place, one per type of notification: a thing, so a project or a session can override the whole
// Pi's. It keeps only what differs from the types' own defaults, so a changed default reaches everyone who never chose.
import { admin, bool, editor, map, method, obj, type Static, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "../messages.ts";
import { TypeName } from "../own.ts";
import { pagerPlugin } from "../plugin.ts";

/** The types switched differently from their default, by name. */
export const Changed = map(bool());
export type Changed = Static<typeof Changed>;

export const SettingsKind = pagerPlugin.thing("settings", {
	version: 1,
	make: { atLeast: { people: editor, agents: admin } },
	override: true,
	state: { changed: Changed },
	methods: { switchType: method(obj({ type: TypeName, on: bool() }), Changed) },
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["changed"], atLeast: viewer },
		edit: {
			label: messages.message("tickEdit"),
			gives: ["read", "switchType"],
			atLeast: { people: editor, agents: admin },
		},
	},
	input: obj({ changed: Changed }),
	seed: { name: "Notifications", input: { changed: {} } },
});

/** A type of notification, as far as its switch goes. */
export type Type = { readonly name: string; readonly on: boolean };

export const isOn = ({ name, on }: Type, changed: Changed): boolean => changed[name] ?? on;

/** `changed` with `type` switched. */
export function switched(changed: Changed, { name, on: byDefault }: Type, on: boolean): Changed {
	const { [name]: _, ...rest } = changed;
	return on === byDefault ? rest : { ...rest, [name]: on };
}
