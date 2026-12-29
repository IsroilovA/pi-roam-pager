// What a real browser can't show in page.test.ts, which has the other obstacles: Pi inside another page's frame, as a
// page can't fake its own top window, and a browser with Pi's service worker but not ours.
import assert from "node:assert/strict";
import { afterEach, it, mock } from "node:test";
import type { ThisDevice } from "../page/device.ts";
import { followBrowser, obstacle } from "../page/this-browser.ts";

afterEach(() => void Reflect.deleteProperty(globalThis, "window"));

it("says that Pi is inside another page", () => {
	const page = { isSecureContext: false, top: {} };
	Reflect.set(globalThis, "window", page);
	assert.equal(obstacle(), "inFrame");
	Reflect.set(page, "top", page);
	assert.equal(obstacle(), "insecure");
});

it("leaves Pi's own service worker alone where this device never had notifications on", async (t) => {
	const page = { isSecureContext: false, addEventListener() {}, removeEventListener() {} };
	Reflect.set(page, "top", page);
	Reflect.set(globalThis, "window", page);
	const unsubscribe = mock.fn();
	// Safari outside the Home Screen: no `getNotifications`. Its scope holds our worker's too, so a browser answers it.
	const ofPi = { scope: "https://pi.test/", pushManager: { getSubscription: async () => ({ unsubscribe }) } };
	t.mock.getter(globalThis, "navigator", () => ({ serviceWorker: { getRegistration: async () => ofPi } }));
	let device: ThisDevice | undefined;
	followBrowser((found) => {
		device = found;
	});
	await device?.takeAway({ tag: "done" });
	await device?.turnOff();
	assert.equal(unsubscribe.mock.callCount(), 0);
});
