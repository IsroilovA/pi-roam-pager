// Encrypts a push so that only the browser can read it (RFC 8291, in RFC 8188's `aes128gcm` form).
import { createCipheriv, createECDH, type ECDH, hkdfSync, randomBytes } from "node:crypto";
import type { PushAddress } from "../../own.ts";

/** The header's record size. The whole push is one record, which must be smaller. */
const RECORD_BYTES = 4096;
/** Marks the last record. */
const LAST = Buffer.of(2);

/** A one-time key pair and salt; every push needs its own. */
export type Once = { readonly keys: ECDH; readonly salt: Buffer };

export function freshOnce(): Once {
	const keys = createECDH("prime256v1");
	keys.generateKeys();
	return { keys, salt: randomBytes(16) };
}

const derive = (secret: Buffer, salt: Buffer, info: Buffer | string, bytes: number) =>
	Buffer.from(hkdfSync("sha256", secret, salt, info, bytes));

export function encrypt(
	text: string,
	{ p256dh, auth }: Pick<PushAddress, "p256dh" | "auth">,
	{ keys, salt }: Once = freshOnce(),
): Buffer {
	const browserKey = Buffer.from(p256dh, "base64url");
	const ownKey = keys.getPublicKey();
	const shared = keys.computeSecret(browserKey);
	const info = Buffer.concat([Buffer.from("WebPush: info\0"), browserKey, ownKey]);
	const secret = derive(shared, Buffer.from(auth, "base64url"), info, 32);
	const cipher = createCipheriv(
		"aes-128-gcm",
		derive(secret, salt, "Content-Encoding: aes128gcm\0", 16),
		derive(secret, salt, "Content-Encoding: nonce\0", 12),
	);
	const recordSize = Buffer.alloc(4);
	recordSize.writeUInt32BE(RECORD_BYTES);
	return Buffer.concat([
		salt,
		recordSize,
		Buffer.of(ownKey.length),
		ownKey,
		cipher.update(Buffer.concat([Buffer.from(text), LAST])),
		cipher.final(),
		cipher.getAuthTag(),
	]);
}
