// Which sessions each person looks at now: the ones a page of theirs shows (Pi's own `SessionPresence`) while that page is
// visible (`VisiblePage`).
import {
	allow,
	arr,
	constant,
	deny,
	type FacetHost,
	map,
	type PersonId,
	type PiRoamPrincipal,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { SessionPresence } from "@earendil-works/pi-roam/v1/sessions";
import { VisiblePage } from "../own.ts";
import { pagerPlugin } from "../plugin.ts";

export const Watching = pagerPlugin.local("watching", {
	version: 1,
	params: {},
	members: { byPerson: map(arr(WorkspaceId)) },
});

export function serveWatching(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(VisiblePage, () => ({}), {
		admit: (_params, principal) =>
			constant(principal.kind === "person" ? allow({}) : deny("pager: only people look at pages")),
	});
	host.serve(Watching, (_params, self) => ({
		byPerson: self.derive([host.references(VisiblePage), host.references(SessionPresence)], ([visible, showing]) => {
			const pages = new Set(visible.map(({ incarnation }) => incarnation));
			const byPerson = new Map<PersonId, Set<WorkspaceId>>();
			for (const { params, principal, incarnation } of showing) {
				if (principal?.kind !== "person" || !pages.has(incarnation)) continue;
				const sessions = byPerson.get(principal.person) ?? new Set<WorkspaceId>();
				byPerson.set(principal.person, sessions.add(params.session));
			}
			return Object.fromEntries([...byPerson].map(([person, sessions]) => [person, [...sessions].sort()]));
		}),
	}));
}
