// Sends one notification to one device: what it shows there, and to which address.
import {
	type FacetHost,
	method,
	obj,
	opt,
	type PiRoamPrincipal,
	SignInId,
	type Static,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { MyPreferences, readPreferenceValue } from "@earendil-works/pi-roam/v1/preferences";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { PiPath } from "../own.ts";
import { pagerPlugin } from "../plugin.ts";
import { opensAt } from "../spec/schemas.ts";
import { isSignedIn } from "./access.ts";
import { type Device, Devices } from "./devices.ts";
import { payloadOf } from "./push/message.ts";
import { Handed, handOver } from "./push/push-service.ts";
import { VapidKeys } from "./push/vapid-keys.ts";
import { ShowText } from "./show-text.ts";

/** What a device is told. */
export const Told = obj({
	/** Whom it comes from: a session's or a plugin's name. */
	source: str(),
	/** The title of its type. */
	about: str(),
	title: opt(str()),
	message: opt(str()),
	open: PiPath,
	tag: str(),
	/** What it is about, none for the whole Pi. */
	place: opt(WorkspaceId),
});
export type Told = Static<typeof Told>;

export const Sender = pagerPlugin.local("sender", {
	version: 1,
	params: {},
	members: {
		/** Tries once. A device that is signed out or gave its address up is removed, and `gone`. */
		send: method(obj({ signIn: SignInId, told: Told }), Handed),
	},
});

export function serveSender(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Sender, (_params, self) => {
		const devices = self.get(Devices, {});
		const vapid = self.get(VapidKeys, {});
		const runtime = self.registry(ServerRuntime);

		/** Pi gives a preference only to the person it is of. */
		const showsText = ({ person }: Device, ctx: Parameters<typeof devices.get>[1]) =>
			runtime.value.host.root(
				async (as) => {
					const { current } = await as.get(MyPreferences, { key: ShowText.name });
					return readPreferenceValue(ShowText, current.value);
				},
				ctx,
				{ principal: { kind: "person", person, name: "" } },
			);

		return {
			send: async ({ signIn, told }, ctx) => {
				const device = await devices.get({ signIn }, ctx);
				if (device === null) return { kind: "gone" };
				if (!(await isSignedIn(device, ctx))) {
					await devices.remove({ signIn }, ctx);
					return { kind: "gone" };
				}
				const { source, about, title, message, open, tag, place } = told;
				const { address, origin, host } = device;
				const from = host === undefined ? source : `${host.name} · ${source}`;
				const text = await showsText(device, ctx);
				const payload = payloadOf({
					title: text && title !== undefined ? `${from}: ${title}` : from,
					body: (text ? message : undefined) ?? about,
					url: host === undefined ? origin + open : opensAt(host, origin + open),
					tag,
					place,
				});
				const { endpoint } = address;
				const authorization = await vapid.authorization({ audience: new URL(endpoint).origin }, ctx);
				const handed = await handOver(address, payload, { authorization, topic: tag }, ctx);
				if (handed.kind === "gone") await devices.remove({ signIn, endpoint }, ctx);
				return handed;
			},
		};
	});
}
