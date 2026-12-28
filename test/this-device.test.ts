// Inside another page's frame a browser gives no notifications, whatever else it can do: said before anything else but
// Pi's own app. The other obstacles are in page.test.ts, in a real browser, which can't fake its own top window.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { obstacle } from "../page/this-browser.ts";

afterEach(() => void Reflect.deleteProperty(globalThis, "window"));

it("says that Pi is inside another page", () => {
	const page = { isSecureContext: false, top: {} };
	Reflect.set(globalThis, "window", page);
	assert.equal(obstacle(), "inFrame");
	Reflect.set(page, "top", page);
	assert.equal(obstacle(), "insecure");
});
