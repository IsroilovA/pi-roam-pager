// The service worker's script, run in a scope of its own: it shows what came and leads a tap to its page.
//
// Adapted from Alerts by Jan Bureš, MIT: see THIRD_PARTY_NOTICES.md.
import assert from "node:assert/strict";
import { it } from "node:test";
import { runInNewContext } from "node:vm";
import { payloadOf } from "../core/push/message.ts";
import { WORKER_SOURCE } from "../core/service-worker.ts";
import { OPEN_MESSAGE } from "../core/service-worker-names.ts";

type Shown = {
	readonly title: string;
	readonly body?: string;
	readonly data: { readonly tag: string; readonly url: string };
	close(): void;
};

/** The worker started with `pages` open. */
function started(pages: readonly { readonly answers: boolean; readonly focused?: boolean }[]) {
	const did: string[] = [];
	const screen = new Set<Shown>();
	const handlers = new Map<string, (event: object) => void>();
	const self = {
		addEventListener: (name: string, run: (event: object) => void) => handlers.set(name, run),
		registration: {
			getNotifications: async () => [...screen],
			showNotification: async (title: string, options: Omit<Shown, "title" | "close">) => {
				const shown = { title, ...options, close: () => void screen.delete(shown) };
				screen.add(shown);
			},
		},
		clients: {
			matchAll: async () =>
				pages.map(({ answers, focused = false }, index) => ({
					focused,
					postMessage: ({ type, url }: { type: string; url: string }, [port]: MessagePort[]) => {
						assert.equal(type, OPEN_MESSAGE);
						did.push(`ask ${index} ${url}`);
						if (answers) port!.postMessage(true);
						port!.close();
					},
					focus: async () => did.push(`focus ${index}`),
				})),
			openWindow: async (url: string) => did.push(`open ${url}`),
		},
	};
	runInNewContext(WORKER_SOURCE, { self, MessageChannel, setTimeout, clearTimeout });
	const send = async (name: string, event: object) => {
		const waits: Promise<unknown>[] = [];
		handlers.get(name)!({ ...event, waitUntil: (one: Promise<unknown>) => void waits.push(one) });
		await Promise.all(waits);
	};
	const push = (body: string, tag: string) =>
		send("push", {
			data: {
				json: () =>
					JSON.parse(payloadOf({ title: "Fix login", body, url: "https://pi.example/at/w/s", tag, place: "s" })),
			},
		});
	const tap = () => send("notificationclick", { notification: [...screen][0] });
	return { did, screen, push, tap };
}

it("shows each push, in the place of the earlier one of its tag", async () => {
	const { screen, push } = started([]);
	await push("Failed", "one");
	await push("Waiting", "two");
	await push("Finished", "one");
	assert.deepEqual(
		[...screen].map(({ body }) => body),
		["Waiting", "Finished"],
	);
});

it("opens the page in a window that answers, the focused one first, else in a new one", async () => {
	const url = "https://pi.example/at/w/s";
	for (const [pages, expected] of [
		[
			[{ answers: true }, { answers: true, focused: true }],
			[`ask 1 ${url}`, "focus 1"],
		],
		[[{ answers: false }], [`ask 0 ${url}`, `open ${url}`]],
		[[], [`open ${url}`]],
	] as const) {
		const { did, screen, push, tap } = started(pages);
		await push("Finished", "one");
		await tap();
		assert.deepEqual(did, expected);
		assert.equal(screen.size, 0);
	}
});
