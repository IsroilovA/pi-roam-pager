// Hands one encrypted push to a browser's push service (Web Push, RFC 8030).
import { createHash } from "node:crypto";
import { type Ctx, checkValue, int, lit, obj, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { PushAddress } from "../../own.ts";
import { encrypt } from "./encryption.ts";

/** How long a push service keeps a push for a device that is off. */
const TTL_S = 24 * 60 * 60;
const TIMEOUT_MS = 10_000;

/** `gone`: the address no longer exists. `later`: it may work after a while, at the earliest after `afterMs`. */
export const Handed = union([
	obj({ kind: lit("sent") }),
	obj({ kind: lit("gone") }),
	obj({ kind: lit("later"), afterMs: int(), why: str() }),
	obj({ kind: lit("refused"), why: str() }),
]);
export type Handed = Static<typeof Handed>;

/** Sends `payload`; `authorization` is the Pi's for this push service, `topic` replaces a waiting push of the same. */
export async function handOver(
	address: PushAddress,
	payload: string,
	{ authorization, topic }: { readonly authorization: string; readonly topic: string },
	ctx: Ctx,
): Promise<Handed> {
	if (checkValue(PushAddress, address) !== undefined) throw new Error("not the address of a browser's push service");
	const timeout = AbortSignal.timeout(TIMEOUT_MS);
	let response: Response;
	try {
		response = await fetch(address.endpoint, {
			method: "POST",
			headers: {
				Authorization: authorization,
				"Content-Encoding": "aes128gcm",
				"Content-Type": "application/octet-stream",
				TTL: String(TTL_S),
				// Shown to a person, so it may wake the device.
				Urgency: "high",
				// At most 32 base64url characters.
				Topic: createHash("sha256").update(topic).digest("base64url").slice(0, 32),
			},
			body: new Uint8Array(encrypt(payload, address)),
			// A redirect could lead anywhere, also into the owner's network.
			redirect: "manual",
			signal: ctx.abortSignal === undefined ? timeout : AbortSignal.any([ctx.abortSignal, timeout]),
		});
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		return { kind: "later", afterMs: 0, why: error instanceof Error ? error.name : "network" };
	}
	await response.body?.cancel();
	const { status } = response;
	if (response.ok) return { kind: "sent" };
	if (status === 404 || status === 410) return { kind: "gone" };
	const why = `HTTP ${status}`;
	if (status !== 429 && status < 500) return { kind: "refused", why };
	// Seconds; a date reads as none.
	const seconds = Number.parseInt(response.headers.get("retry-after") ?? "", 10);
	return { kind: "later", afterMs: (seconds || 0) * 1000, why };
}
