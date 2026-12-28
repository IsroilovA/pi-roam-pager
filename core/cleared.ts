// What was taken back, told to the open pages of the person who had it.
import { event, type FacetHost, method, obj, PersonId, type PiRoamPrincipal, str } from "@earendil-works/pi-roam/v1";
import { pagerPlugin } from "../plugin.ts";

/** `tag`: as on the device, with its plugin's name before it. */
const Taken = obj({ person: PersonId, tag: str() });

export const Cleared = pagerPlugin.local("cleared", {
	version: 1,
	params: {},
	members: { tell: method(Taken), cleared: event(Taken) },
});

export function serveCleared(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Cleared, (_params, self) => {
		const cleared = self.events<{ person: PersonId; tag: string }>();
		return {
			cleared,
			tell: async (taken) => {
				cleared.emit(taken);
				return null;
			},
		};
	});
}
