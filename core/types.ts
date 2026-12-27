// Serves the registry of notification types and its list for pages and agents.
import {
	allow,
	collectedByKey,
	constant,
	deny,
	type FacetHost,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { NotificationTypes } from "../contract.server.ts";
import { TypeList } from "../own.ts";

export function serveTypes(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(NotificationTypes, {
		compose: (table, { report }) => collectedByKey(table, ({ name }) => name, report),
	});
	host.serve(
		TypeList,
		(_params, _principal, _admitted, self) => ({
			types: self.derive([self.registry(NotificationTypes)], ([types]) =>
				[...types.values()].map(({ value }) => value),
			),
		}),
		{
			admit: (_params, principal) =>
				constant(principal.kind === "server" ? deny("pager: people and agents only") : allow({})),
		},
	);
}
