// A stand-in for the browsers' push services: it takes the place of `fetch` and keeps what is sent there. And the
// browsers behind it: their addresses, and reading what was encrypted for them.
import { createECDH, randomBytes } from "node:crypto";
import { mock } from "node:test";
import ece from "http_ece";
import type { PushAddress } from "../own.ts";

export type SentPush = {
	readonly endpoint: string;
	readonly headers: Headers;
	readonly body: Uint8Array;
	readonly redirect: string | undefined;
};

export type PushServices = {
	readonly pushes: readonly SentPush[];
	/** The status each next push to `endpoint` gets; 201 by default. */
	answer(endpoint: string, status: number): void;
	/** Leaves the next push without an answer. */
	hang(): void;
	/** The pushes once there are `count`. */
	received(count: number): Promise<readonly SentPush[]>;
	close(): void;
};

const HOSTS =
	/^https:\/\/(fcm\.googleapis\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|wns2\.notify\.windows\.com)\//;

export function pushServices(): PushServices {
	const pushes: SentPush[] = [];
	const statuses = new Map<string, number>();
	let hangs = false;
	const waiting = new Set<() => void>();
	const real = globalThis.fetch;
	const standIn = mock.method(globalThis, "fetch", async (...[url, init]: Parameters<typeof fetch>) => {
		const endpoint = String(url);
		if (!HOSTS.test(endpoint)) return real(url, init);
		pushes.push({
			endpoint,
			headers: new Headers(init?.headers),
			body: init?.body as Uint8Array,
			redirect: init?.redirect,
		});
		for (const wake of waiting) wake();
		if (hangs) {
			hangs = false;
			return new Promise<Response>((_, reject) =>
				init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)),
			);
		}
		return new Response(null, { status: statuses.get(endpoint) ?? 201 });
	});
	return {
		pushes,
		answer: (endpoint, status) => void statuses.set(endpoint, status),
		hang: () => {
			hangs = true;
		},
		received: (count) =>
			new Promise((resolve) => {
				const wake = () => {
					if (pushes.length < count) return;
					waiting.delete(wake);
					resolve(pushes);
				};
				waiting.add(wake);
				wake();
			}),
		close: () => standIn.mock.restore(),
	};
}

/** What a device shows, as its push says. */
export type Shown = {
	readonly title: string;
	readonly body: string;
	readonly navigate: string;
	readonly tag: string;
	readonly data: { readonly url: string; readonly tag: string; readonly place?: string };
};

export type TestBrowser = {
	readonly name: string;
	readonly address: PushAddress;
	/** What it got from `services`, oldest first. */
	shown(services: PushServices): Shown[];
};

export const GOOGLE = "https://fcm.googleapis.com/fcm/send/";
export const APPLE = "https://web.push.apple.com/";

export function testBrowser(name: string, service = GOOGLE): TestBrowser {
	const keys = createECDH("prime256v1");
	const p256dh = keys.generateKeys("base64url");
	const auth = randomBytes(16).toString("base64url");
	const endpoint = service + name;
	return {
		name,
		address: { endpoint, p256dh, auth },
		shown: ({ pushes }) =>
			pushes
				.filter((push) => push.endpoint === endpoint)
				.map(({ body }) => {
					const text = ece.decrypt(Buffer.from(body), {
						version: "aes128gcm",
						privateKey: keys,
						authSecret: auth,
					});
					const { web_push, notification } = JSON.parse(text.toString("utf8"));
					if (web_push !== 8030) throw new Error("not declarative");
					return notification;
				}),
	};
}
