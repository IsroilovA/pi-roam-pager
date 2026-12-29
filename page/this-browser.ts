// This device where the browser itself notifies: whether it can, its subscription, and what it shows.
//
// Adapted from Alerts by Jan Bureš, MIT: see THIRD_PARTY_NOTICES.md.
import { WORKER_PATH, WORKER_SCOPE } from "../core/service-worker-names.ts";
import type { PushAddress } from "../own.ts";
import type { Over } from "../spec/schemas.ts";
import { type Follow, type Obstacle, refused } from "./device.ts";

/** Permission may change in the browser's or the device's own settings, so each return to the page looks again. */
export const followBrowser: Follow = (found) => {
	const look = () =>
		found({
			standing: obstacle() ?? (Notification.permission === "granted" ? "allowed" : "notAsked"),
			turnOn: async (key) => {
				const { permission } = Notification;
				// First: a browser asks only while a press lasts.
				const answer = permission === "granted" ? permission : await Notification.requestPermission();
				look();
				if (answer !== "granted") throw refused(answer === "denied" ? "denied" : "dismissed");
				return subscribe(key);
			},
			turnOff: unsubscribe,
			takeAway,
		});
	look();
	window.addEventListener("focus", look);
	return () => window.removeEventListener("focus", look);
};

type HostWindow = {
	readonly webkit?: { readonly messageHandlers?: { readonly piHost?: unknown } };
	readonly chrome?: { readonly webview?: unknown };
};

/** The first thing in the way, the one to solve first. */
export function obstacle(): Obstacle | undefined {
	const { webkit, chrome } = window as HostWindow;
	if (webkit?.messageHandlers?.piHost !== undefined || chrome?.webview !== undefined) return "inApp";
	if (window.top !== window) return "inFrame";
	if (!window.isSecureContext) return "insecure";
	if (isApplePhone()) {
		if (!window.matchMedia("(display-mode: standalone)").matches) return "notOnHomeScreen";
		// Declarative Web Push came with 18.4, and this with it.
		if (!("pushManager" in window)) return "oldSystem";
	}
	if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return "unsupported";
	return Notification.permission === "denied" ? "denied" : undefined;
}

/** An iPad says it is a Mac, one with touch. */
function isApplePhone(): boolean {
	const { userAgent, maxTouchPoints } = navigator;
	return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

/** This browser's address for pushes signed with the Pi's `key`: the one it has, or a new one. */
async function subscribe(key: string): Promise<PushAddress> {
	try {
		const registration = await navigator.serviceWorker.register(WORKER_PATH, { scope: WORKER_SCOPE });
		await started(registration);
		const { pushManager } = registration;
		const before = await pushManager.getSubscription();
		const isOurs = before !== null && base64url(before.options.applicationServerKey) === key;
		// One made for a key the Pi has lost takes no push any more.
		if (!isOurs) await before?.unsubscribe();
		const subscription = isOurs
			? before
			: await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
		const { endpoint = "", keys } = subscription.toJSON();
		return { endpoint, p256dh: keys?.p256dh ?? "", auth: keys?.auth ?? "" };
	} catch (error) {
		throw refused("subscribeFailed", error);
	}
}

async function unsubscribe(): Promise<void> {
	const registration = await ownRegistration();
	await (await registration?.pushManager.getSubscription())?.unsubscribe();
}

/** Our service worker's, once this device had notifications on. Until then a browser answers with Pi's, whose scope holds ours. */
async function ownRegistration(): Promise<ServiceWorkerRegistration | undefined> {
	if (!("serviceWorker" in navigator)) return undefined;
	const registration = await navigator.serviceWorker.getRegistration(WORKER_SCOPE);
	return registration?.scope.endsWith(WORKER_SCOPE) ? registration : undefined;
}

type ShownData = { readonly tag?: string; readonly place?: string };

async function takeAway(over: Over): Promise<void> {
	const registration = await ownRegistration();
	for (const shown of (await registration?.getNotifications()) ?? []) {
		const { tag, place = "" } = (shown.data ?? {}) as ShownData;
		if ("tag" in over ? tag === over.tag : over.places.includes(place)) shown.close();
	}
}

function started(registration: ServiceWorkerRegistration): Promise<void> {
	const worker = registration.installing ?? registration.waiting;
	if (registration.active !== null || worker === null) return Promise.resolve();
	return new Promise((resolve, reject) => {
		worker.addEventListener("statechange", () => {
			if (worker.state === "activated") resolve();
			if (worker.state === "redundant") reject(new Error("the service worker did not start"));
		});
	});
}

function base64url(bytes: ArrayBuffer | null): string {
	return btoa(String.fromCharCode(...new Uint8Array(bytes ?? new ArrayBuffer())))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replace(/=+$/, "");
}
