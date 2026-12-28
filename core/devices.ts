// The devices people turned notifications on for: one per sign-in, a browser's.
import {
	arr,
	eq,
	type FacetHost,
	inArray,
	map,
	method,
	nul,
	obj,
	opt,
	PersonId,
	type PiRoamPrincipal,
	query,
	SignInId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { PushAddress } from "../own.ts";
import { pagerPlugin } from "../plugin.ts";
import { Host } from "../spec/schemas.ts";

/**
 * `origin` is the address its page was opened at, where a tap has to lead: a Pi may have several. `host` is the page
 * around that one, if it notifies.
 */
export const Device = obj({
	signIn: SignInId,
	person: PersonId,
	address: PushAddress,
	origin: str(),
	host: opt(Host),
});
export type Device = Static<typeof Device>;

const DevicesTable = pagerPlugin.table("my-devices", {
	version: 1,
	columns: {
		signIn: SignInId,
		person: PersonId,
		endpoint: str(),
		p256dh: str(),
		auth: str(),
		origin: str(),
		/** Its host's, "" without one. */
		name: str(),
		opens: str(),
	},
	key: ["signIn"],
	indexes: { by_endpoint: ["endpoint", "signIn"], by_person: ["person", "signIn"] },
});

/** The devices (server only; it checks no caller). */
export const Devices = pagerPlugin.local("devices", {
	version: 1,
	params: {},
	members: {
		/** The people who have a device, each with their devices' sign-ins and hosts. */
		byPerson: map(arr(obj({ signIn: SignInId, opens: str() }))),
		get: method(obj({ signIn: SignInId }), union([Device, nul()])),
		/** Sets the sign-in's device. An address belongs to the last sign-in that registered it: a browser has one user. */
		put: method(Device),
		/** Removes the sign-in's device; with `endpoint`, only while that is still its address. */
		remove: method(obj({ signIn: SignInId, endpoint: opt(str()) })),
		forget: method(obj({ persons: arr(PersonId) })),
	},
});

/** More devices than one Pi has. */
const DEVICES_MAX = 10_000;

export function serveDevices(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Devices, (_params, self) => {
		const devices = self.table(DevicesTable);
		const all = self.query(devices, query(DevicesTable), DEVICES_MAX);
		return {
			byPerson: self.derive([all], ([rows]) => {
				const byPerson: Record<PersonId, { signIn: SignInId; opens: string }[]> = {};
				for (const { person, signIn, opens } of rows)
					byPerson[person] = [...(byPerson[person] ?? []), { signIn, opens }];
				return byPerson;
			}),
			get: ({ signIn }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(devices, { signIn });
					if (row === undefined) return null;
					const { person, origin, endpoint, p256dh, auth, name, opens } = row;
					const address = { endpoint, p256dh, auth };
					return { signIn, person, origin, address, ...(opens === "" ? {} : { host: { name, opens } }) };
				}, ctx),
			put: ({ address, host = { name: "", opens: "" }, ...device }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(devices, (row) => eq(row.endpoint, address.endpoint));
					tx.put(devices, { ...device, ...address, ...host });
					return null;
				}, ctx),
			remove: ({ signIn, endpoint }, ctx) =>
				self.tx(async (tx) => {
					const device = await tx.get(devices, { signIn });
					if (device !== undefined && (endpoint === undefined || device.endpoint === endpoint))
						tx.delete(devices, { signIn });
					return null;
				}, ctx),
			forget: ({ persons }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(devices, (row) => inArray(row.person, persons));
					return null;
				}, ctx),
		};
	});
}
