// Reads a person's preference on the server: as that person, for Pi gives it to nobody else.
import type { Context, PersonId, Preference } from "@earendil-works/pi-roam/v1";
import { MyPreferences, readPreferenceValue } from "@earendil-works/pi-roam/v1/preferences";
import type { ServerRuntime } from "@earendil-works/pi-roam/v1/server";

export const preferenceOf = <T extends Preference["default"]>(
	{ host }: ServerRuntime,
	person: PersonId,
	preference: Preference<T>,
	ctx: Context,
): Promise<T> =>
	host.root(
		async (as) => {
			const { current } = await as.get(MyPreferences, { key: preference.name });
			return readPreferenceValue(preference, current.value);
		},
		ctx,
		{ principal: { kind: "person", person, name: "" } },
	);
