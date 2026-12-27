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

/** `origin` is the address its page was opened at, where a tap has to lead: a Pi may have several. */
export const Device = obj({
	signIn: SignInId,
	person: PersonId,
	address: PushAddress,
	origin: str(),
});
export type Device = Static<typeof Device>;

const DevicesTable = pagerPlugin.table("devices", {
	version: 1,
	columns: {
		signIn: SignInId,
		person: PersonId,
		endpoint: str(),
		p256dh: str(),
		auth: str(),
		origin: str(),
	},
	key: ["signIn"],
	indexes: { by_endpoint: ["endpoint", "signIn"], by_person: ["person", "signIn"] },
});

/** The devices (server only; it checks no caller). */
export const Devices = pagerPlugin.local("devices", {
	version: 1,
	params: {},
	members: {
		/** The people who have a device, each with their devices' sign-ins. */
		byPerson: map(arr(SignInId)),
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
				const byPerson: Record<PersonId, SignInId[]> = {};
				for (const { person, signIn } of rows) byPerson[person] = [...(byPerson[person] ?? []), signIn];
				return byPerson;
			}),
			get: ({ signIn }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(devices, { signIn });
					if (row === undefined) return null;
					const { person, origin, endpoint, p256dh, auth } = row;
					return { signIn, person, origin, address: { endpoint, p256dh, auth } };
				}, ctx),
			put: ({ address, ...device }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(devices, (row) => eq(row.endpoint, address.endpoint));
					tx.put(devices, { ...device, ...address });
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
