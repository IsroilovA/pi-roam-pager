// A page's push manager and permission, for a browser without a push service: kept over page loads, as a browser does.
//
// Adapted from Alerts by Jan Bureš, MIT: see THIRD_PARTY_NOTICES.md.
import type { PushAddress } from "../own.ts";

export function pushStandIn({ endpoint, p256dh, auth }: PushAddress): string {
	return `(() => {
	const bytes = (text) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
	const of = (key) => ({
		options: { applicationServerKey: bytes(key).buffer },
		toJSON: () => ({ endpoint: localStorage.getItem("test-endpoint") ?? ${JSON.stringify(endpoint)}, keys: ${JSON.stringify({ p256dh, auth })} }),
		unsubscribe: async () => { localStorage.removeItem("test-push"); return true; },
	});
	PushManager.prototype.getSubscription = async () => {
		const key = localStorage.getItem("test-push");
		return key === null ? null : of(key);
	};
	PushManager.prototype.subscribe = async ({ userVisibleOnly, applicationServerKey }) => {
		if (!userVisibleOnly || bytes(applicationServerKey).length !== 65) throw new Error("bad options");
		localStorage.setItem("test-push", applicationServerKey);
		return of(applicationServerKey);
	};
	Object.defineProperty(Notification, "permission", {
		configurable: true,
		get: () => localStorage.getItem("test-permission") ?? "default",
	});
	Notification.requestPermission = async () => {
		window.asked = (window.asked ?? 0) + 1;
		if (!navigator.userActivation.isActive) throw new Error("asked outside a press");
		localStorage.setItem("test-permission", "granted");
		return "granted";
	};
})();`;
}
