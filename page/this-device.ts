// This browser's side of push: whether it can, its subscription, and what it shows. Only `askPermission` asks for
// anything, and only a press calls it.
//
// Adapted from Alerts by Jan Bureš, MIT: see THIRD_PARTY_NOTICES.md.
import { invalid } from "@earendil-works/pi-roam/v1";
import { WORKER_PATH, WORKER_SCOPE } from "../core/service-worker-names.ts";
import { messages } from "../messages.ts";
import type { PushAddress } from "../own.ts";

/** Why this browser can't have notifications: a message's key. */
export type Obstacle = "inApp" | "inFrame" | "insecure" | "notOnHomeScreen" | "oldSystem" | "unsupported" | "denied";

type HostWindow = {
	readonly webkit?: { readonly messageHandlers?: { readonly piHost?: unknown } };
	readonly chrome?: { readonly webview?: unknown };
};

/** The first thing in the way, the one to solve first; `undefined`: nothing. */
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

export const isAllowed = () => obstacle() === undefined && Notification.permission === "granted";

/** Has to come first in a press: a browser asks only while that lasts. */
export async function askPermission(): Promise<void> {
	const answer = await Notification.requestPermission();
	if (answer !== "granted")
		throw invalid("args", "pager: not allowed", {
			message: messages.message(answer === "denied" ? "denied" : "dismissed"),
		});
}

/** This browser's address for pushes signed with the Pi's `key`: the one it has, or a new one. */
export async function subscribe(key: string): Promise<PushAddress> {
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
		throw invalid("args", `pager: the browser did not subscribe: ${String(error)}`, {
			message: messages.message("subscribeFailed"),
		});
	}
}

export async function unsubscribe(): Promise<void> {
	const registration = await navigator.serviceWorker.getRegistration(WORKER_SCOPE);
	await (await registration?.pushManager.getSubscription())?.unsubscribe();
}

type ShownData = { readonly tag?: string; readonly place?: string };

/** Takes the notifications `isOver` says yes to off the screen, where the browser lists them. */
export async function takeAway(isOver: (data: ShownData) => boolean): Promise<void> {
	if (!("serviceWorker" in navigator)) return;
	const registration = await navigator.serviceWorker.getRegistration(WORKER_SCOPE);
	for (const shown of (await registration?.getNotifications()) ?? [])
		if (isOver((shown.data ?? {}) as ShownData)) shown.close();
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
