// The browser's side while no page is open: a service worker of our own beside Pi's, which has no push handler. Its scope
// is only the folder it is served from, so it controls no page and Pi's stays as it is.
// Subscribing through Pi's instead would work on Apple's devices only, and share its one subscription with other plugins.
//
// Adapted from Alerts by Jan Bureš, MIT: see THIRD_PARTY_NOTICES.md.
import { contribute, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { Http } from "@earendil-works/pi-roam/v1/server";
import { pagerPlugin } from "../plugin.ts";
import { OPEN_MESSAGE, WORKER_PATH } from "./service-worker-names.ts";

/** Shows a push (`push/message.ts`) and opens its page. Apple's newer browsers do both without it. */
export const WORKER_SOURCE = `
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("push", (event) => {
	const { title, body, navigate, data } = event.data.json().notification;
	event.waitUntil(show(title, { body, data: { ...data, url: navigate }, icon: "/icons/icon-192.png" }));
});

// Closed by hand and not replaced by its tag: Chrome on a Mac replaces silently, even when asked to alert again.
const show = async (title, options) => {
	const earlier = await self.registration.getNotifications();
	await self.registration.showNotification(title, options);
	for (const one of earlier) if (one.data?.tag === options.data.tag) one.close();
};

self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	event.waitUntil(open(event.notification.data.url));
});

// A tap allows one focus or one new window, so a page says it is there before it is focused.
const open = async (url) => {
	const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
	pages.sort((a, b) => Number(b.focused) - Number(a.focused));
	for (const page of pages) if (await goes(page, url)) return page.focus();
	return self.clients.openWindow(url);
};

const goes = (page, url) => new Promise((resolve) => {
	const { port1, port2 } = new MessageChannel();
	const timer = setTimeout(() => resolve(false), 700);
	port1.onmessage = () => { clearTimeout(timer); resolve(true); };
	page.postMessage({ type: ${JSON.stringify(OPEN_MESSAGE)}, url }, [port2]);
});
`;

export function serveServiceWorker(host: FacetHost<PiRoamPrincipal>): void {
	const source = new TextEncoder().encode(WORKER_SOURCE);
	contribute(host, pagerPlugin.id("service-worker"), (self) => {
		self.contribute(Http, {
			routes: {
				[`GET ${WORKER_PATH}`]: {
					// A browser fetches a worker without the page's sign-in, and it holds nothing private.
					public: true,
					handler: async () => ({
						kind: "bytes",
						mime: "text/javascript; charset=utf-8",
						size: source.length,
						read: async (offset, length) => source.slice(offset, offset + length),
						// A file shown inline gets a sandbox that takes the worker's pages away.
						download: "worker.js",
						headers: { "Cache-Control": "no-cache" },
					}),
				},
			},
		});
	});
}
