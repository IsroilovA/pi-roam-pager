// VAPID (RFC 8292): the key pair and signature that tell a push service who sends.
import { createPrivateKey, generateKeyPairSync, sign } from "node:crypto";

export type VapidKeyPair = {
	/** As browsers and push services take it: the raw point, base64url. */
	readonly publicKey: string;
	/** PKCS #8, DER. */
	readonly privateKey: Uint8Array;
};

/** Whom a push service may ask about these pushes: the project, not the Pi's owner. */
const SUBJECT = "https://github.com/IsroilovA/pi-roam-pager";
/** How long a signature lasts; 24 hours at most. */
const LASTS_S = 12 * 60 * 60;

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

export function makeVapidKeys(): VapidKeyPair {
	const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
	const { x = "", y = "" } = publicKey.export({ format: "jwk" });
	const point = Buffer.concat([Buffer.of(4), Buffer.from(x, "base64url"), Buffer.from(y, "base64url")]);
	return {
		publicKey: point.toString("base64url"),
		privateKey: privateKey.export({ format: "der", type: "pkcs8" }),
	};
}

/** The `Authorization` header for the push service at `audience`, an origin. */
export function vapidAuthorization({ publicKey, privateKey }: VapidKeyPair, audience: string): string {
	const claims = { aud: audience, exp: Math.floor(Date.now() / 1000) + LASTS_S, sub: SUBJECT };
	const signed = `${base64url({ typ: "JWT", alg: "ES256" })}.${base64url(claims)}`;
	const key = createPrivateKey({ key: Buffer.from(privateKey), format: "der", type: "pkcs8" });
	const signature = sign("sha256", Buffer.from(signed), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
	return `vapid t=${signed}.${signature}, k=${publicKey}`;
}
