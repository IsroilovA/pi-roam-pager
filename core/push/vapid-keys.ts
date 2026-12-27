// The Pi's VAPID keys, made once: the private one is kept in Pi's vault and never leaves this file.
import { type FacetHost, method, obj, type PiRoamPrincipal, str, ThingId, until } from "@earendil-works/pi-roam/v1";
import { FileVaultKind } from "@earendil-works/pi-roam/v1/secrets";
import { OneThing, thingServer } from "@earendil-works/pi-roam/v1/server";
import { Secrets, valueUnavailable, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { pagerPlugin } from "../../plugin.ts";
import { makeVapidKeys, vapidAuthorization } from "./vapid.ts";

/** A secret in the vault belongs to a thing: this one, made by Pi. It has no ticks, so nobody sees it. */
export const KeyHolderKind = pagerPlugin.thing("key-holder", {
	version: 1,
	seed: { name: "Pager", input: {} },
	input: obj({}),
	ticks: {},
});

const KeptKeys = pagerPlugin.document("vapid-keys", {
	version: 1,
	schema: obj({ publicKey: str(), thing: ThingId, token: str() }),
	initial: () => ({ publicKey: "", thing: "" as ThingId, token: "" }),
	persist: true,
	checkpointWhen: () => true,
});

/** The Pi's VAPID keys (server only; it checks no caller). */
export const VapidKeys = pagerPlugin.local("vapid-keys", {
	version: 1,
	params: {},
	members: {
		/** "" until the keys are made. */
		publicKey: str(),
		/** The `Authorization` header that shows the push service at `audience`, an origin, who sends. */
		authorization: method(obj({ audience: str() }), str()),
	},
});

export function serveVapidKeys(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, KeyHolderKind, { implement: () => ({}) });
	host.serve(VapidKeys, (_params, self) => {
		const kept = self.document(KeptKeys);
		const secrets = self.get(Secrets, {});
		const vault = self.get(OneThing, { kind: FileVaultKind.name });
		const own = self.get(OneThing, { kind: KeyHolderKind.name });

		self.onLive(async (ctx) => {
			const { thing: holder, token: old } = kept.value;
			if (old !== "") {
				try {
					await withSecret(secrets, { thing: holder, token: old }, () => {}, ctx);
					return;
				} catch (error) {
					// A Pi restored without its vault's key can't read the old one: new keys, and a page renews its device at its next start.
					if (!valueUnavailable(error)) throw error;
				}
			}
			await until(vault.thing, (thing) => thing !== "", ctx);
			const thing = await until(own.thing, (thing) => thing !== "", ctx);
			const made = makeVapidKeys();
			await secrets.keepOnly({ thing }, ctx);
			const token = await secrets.put({ thing, value: made.privateKey }, ctx);
			await kept.change((keys) => Object.assign(keys, { publicKey: made.publicKey, thing, token }), ctx);
		});

		return {
			publicKey: self.derive([kept], ([{ publicKey }]) => publicKey),
			authorization: async ({ audience }, ctx) => {
				const { publicKey, thing, token } = await until(kept, (keys) => keys.token !== "", ctx);
				const sign = (privateKey: Uint8Array) => vapidAuthorization({ publicKey, privateKey }, audience);
				return withSecret(secrets, { thing, token }, sign, ctx);
			},
		};
	});
}
