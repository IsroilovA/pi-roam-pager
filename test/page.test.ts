// The page on a whole Pi in a real browser: turning a device on in a person's settings, a notification coming to its
// real service worker, a tap, a place's switches and Override here. Full pages, because the service worker, the
// permission and the address are the page's own. Only the push service is a stand-in: the test hands each push to the
// service worker as the browser would.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId, sessionOf, until, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	type Browser,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	SHOTS,
	thingsStore,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { Pager } from "../contract.server.ts";
import { Devices } from "../core/devices.ts";
import { SettingsKind } from "../core/place-settings.ts";
import { WORKER_PATH, WORKER_SCOPE } from "../core/service-worker-names.ts";
import { pushServices, type Shown, testBrowser } from "./push-services.ts";
import { pushStandIn } from "./push-stand-in.ts";
import { PLUGIN } from "./world.ts";

const MINE = "/?modal=pi.chrome.me/notifications";
const REGISTRATION = `navigator.serviceWorker.getRegistration(${JSON.stringify(WORKER_SCOPE)})`;

for (const [name, viewport, colorScheme] of [
	["desktop", DESKTOP, "light"],
	["phone", PHONE, "dark"],
] as const)
	it(
		`turns this device on, tests it, shows and takes away notifications (${name})`,
		{ skip: BROWSER_SKIP },
		async () => {
			const services = pushServices();
			const device = testBrowser(name);
			const page = await opened(viewport, colorScheme);
			try {
				const { browser, server } = page;
				await browser.call("Page.addScriptToEvaluateOnNewDocument", { source: pushStandIn(device.address) });
				await allowNotifications(browser, page.origin);
				await page.open(MINE);
				await browser.wait(`document.querySelector("[data-pager-here]") !== null`);
				assert.equal(await browser.evaluate("window.asked ?? 0"), 0, "nothing is asked before the press");
				await browser.screenshot(join(SHOTS, `pager-mine-off-${name}.png`));
				await browser.click("[data-pager-here]");
				await browser.wait(`document.querySelector("[data-pager-test]:enabled") !== null`);
				assert.equal(
					await browser.evaluate(`${REGISTRATION}.then((one) => new URL(one.active.scriptURL).pathname)`),
					WORKER_PATH,
				);
				await browser.click("[data-pager-test]");
				await services.received(1);
				assert.equal(device.shown(services).length, 1);
				await browser.screenshot(join(SHOTS, `pager-mine-on-${name}.png`));

				const session = await makeSession(page);
				const tell = (message: string) =>
					server.host.root(
						async (ctx) =>
							(await ctx.get(Pager, {})).notify(
								{ type: "aisroilov.pager.failed", audience: { kind: "session", session }, message },
								ctx,
							),
						context,
					);
				await tell("No model.");
				await services.received(2);
				const notification = device.shown(services)[1]!;
				assert.equal(notification.navigate, `${page.origin}/at/w/${session}`);
				await deliver(browser, page.origin, notification);
				await eventually(
					browser,
					`${REGISTRATION}.then((one) => one.getNotifications()).then((all) => all.length === 1)`,
				);
				assert.deepEqual(
					await browser.evaluate(
						`${REGISTRATION}.then((one) => one.getNotifications()).then(([one]) => [one.title, one.body])`,
					),
					["Fix login", "No model."],
				);
				// What the service worker asks an open page after a tap.
				await browser.evaluate(`navigator.serviceWorker.dispatchEvent(new MessageEvent("message", {
				data: { type: "aisroilov.pager.open", url: ${JSON.stringify(notification.navigate)} } }))`);
				await browser.wait(`location.pathname.endsWith("/${session}")`);
				await eventually(
					browser,
					`${REGISTRATION}.then((one) => one.getNotifications()).then((all) => all.length === 0)`,
				);
				await tell("Again.");
				await until(server.host.activity, ({ jobs }) => jobs === 0, context);
				assert.equal(services.pushes.length, 2, "the session is on screen");

				await page.open(MINE);
				await browser.wait(`document.querySelector("[data-pager-test]:enabled") !== null`);
				await browser.click("[data-pager-here]");
				await browser.wait(`document.querySelector("[data-pager-here][data-unchecked]") !== null`);
				assert.deepEqual(
					await server.host.root(async (ctx) => (await ctx.get(Devices, {})).byPerson.value, context),
					{},
				);
				assert.deepEqual([browser.errors, server.errors], [[], []]);
			} finally {
				await page.close(context);
				services.close();
			}
		},
	);

it("renews a changed address at the page's start, without asking", { skip: BROWSER_SKIP }, async () => {
	const services = pushServices();
	const [before, now] = [testBrowser("before"), testBrowser("now")];
	const page = await opened(DESKTOP, "light");
	try {
		const { browser, server } = page;
		await browser.call("Page.addScriptToEvaluateOnNewDocument", { source: pushStandIn(before.address) });
		await page.open(MINE);
		await browser.wait(`document.querySelector("[data-pager-here]") !== null`);
		await browser.click("[data-pager-here]");
		await browser.wait(`document.querySelector("[data-pager-test]:enabled") !== null`);
		await browser.evaluate(`localStorage.setItem("test-endpoint", ${JSON.stringify(now.address.endpoint)})`);
		await page.open("/");
		for (let endpoint: string | undefined; endpoint !== now.address.endpoint; ) {
			await pause();
			endpoint = await server.host.root(async (ctx) => {
				const devices = await ctx.get(Devices, {});
				const [device] = Object.values(devices.byPerson.value).flat();
				return (await devices.get({ signIn: device!.signIn }, ctx))?.address.endpoint;
			}, context);
		}
		assert.equal(await browser.evaluate("window.asked ?? 0"), 0);
	} finally {
		await page.close(context);
		services.close();
	}
});

it(
	"switches a type, found from one's own settings, and a place below overrides it",
	{ skip: BROWSER_SKIP },
	async () => {
		const page = await opened(DESKTOP, "light");
		try {
			const { browser, server } = page;
			const session = await makeSession(page);
			const [finished, failed] = ["finished", "failed"].map((name) => `[data-pager-type="aisroilov.pager.${name}"]`);
			const isOn = (row: string | undefined) => `document.querySelector(\`${row} [data-checked]\`) !== null`;
			await page.open(MINE);
			await browser.wait(`document.querySelector("[data-pager-types]") !== null`);
			await browser.click("[data-pager-types]");
			await browser.wait(`document.querySelector(\`${finished}\`) !== null`);
			await browser.screenshot(join(SHOTS, "pager-types.png"));
			await browser.click(finished!);
			await browser.wait(`!(${isOn(finished)})`);

			await page.open(`/at/w/${session}/settings`);
			await browser.wait(saying("Notifications"));
			await browser.evaluate(`${saying("Notifications")}.click()`);
			await browser.wait(`document.querySelector(\`${finished}\`) !== null`);
			assert.equal(await browser.evaluate(isOn(finished)), false, "as above");
			await browser.evaluate(`${saying("Override here")}.click()`);
			await browser.wait(`document.querySelector(\`[role=dialog] ${failed}\`) !== null`);
			await browser.screenshot(join(SHOTS, "pager-override.png"));
			await browser.click(`[role=dialog] ${failed}`);
			await browser.evaluate(`${saying("Make")}.click()`);
			const byPlace = () => switchesAt(page, session);
			for (let own = await byPlace(); own === undefined; own = await byPlace()) await pause();
			assert.deepEqual(await byPlace(), { "aisroilov.pager.finished": false, "aisroilov.pager.failed": false });
			assert.deepEqual([browser.errors, server.errors], [[], []]);
		} finally {
			await page.close(context);
		}
	},
);

it("says what is in the way", { skip: BROWSER_SKIP }, async () => {
	const page = await opened(PHONE, "light");
	try {
		const { browser } = page;
		const iPhone = `Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)" });`;
		const standalone = `const match = window.matchMedia.bind(window);
			window.matchMedia = (query) => query === "(display-mode: standalone)" ? { matches: true } : match(query);`;
		for (const [why, source] of [
			["inApp", "window.webkit = { messageHandlers: { piHost: {} } };"],
			["insecure", `Object.defineProperty(window, "isSecureContext", { get: () => false });`],
			["notOnHomeScreen", iPhone],
			["oldSystem", iPhone + standalone],
			["unsupported", "delete window.PushManager;"],
			["denied", `Object.defineProperty(Notification, "permission", { get: () => "denied" });`],
		] as const) {
			const script = await browser.call("Page.addScriptToEvaluateOnNewDocument", { source });
			await page.open(MINE);
			await browser.wait(`document.querySelector("[data-pager-why]") !== null`);
			assert.equal(await browser.evaluate(`document.querySelector("[data-pager-why]").dataset.pagerWhy`), why);
			await browser.screenshot(join(SHOTS, `pager-why-${why}.png`));
			await browser.call("Page.removeScriptToEvaluateOnNewDocument", script as object);
		}
	} finally {
		await page.close(context);
	}
});

const opened = (viewport: Viewport, colorScheme: "light" | "dark") =>
	openPage(
		{ plugins: [PLUGIN], as: owner, viewport, colorScheme, serviceWorker: "notifications are shown by one" },
		context,
	);

const pause = () => new Promise((resolve) => setTimeout(resolve, 50));

/** The page's link or button that says `text`, as an expression. */
const saying = (text: string) =>
	`[...document.querySelectorAll("a, button")].find((one) => one.innerText.startsWith("${text}"))`;

/** The switches changed in `session`'s own settings, `undefined` while it has none. */
async function switchesAt({ server }: OpenedPage, session: SessionId) {
	const things = await thingsStore(server.host, context);
	const place = (await things.placesIn(session, context)).find(({ kind }) => kind === SettingsKind.name);
	if (place === undefined) return undefined;
	return server.host.root(async (ctx) => {
		const settings = await ctx.get(SettingsKind.contract, { workspace: session, thing: place.thing });
		return withTicks(settings, "read")?.changed.value;
	}, context);
}

/** Asks until a promise of the page's answers true: `Browser.wait` takes the promise itself for true. */
async function eventually(browser: Browser, expression: string): Promise<void> {
	while (!(await browser.evaluate(expression))) await pause();
}

/** For the service worker, which the page's stand-in doesn't reach. */
async function allowNotifications(browser: Browser, origin: string): Promise<void> {
	// Cast: DevTools' answer.
	const { targetInfo } = (await browser.call("Target.getTargetInfo")) as { targetInfo: { browserContextId: string } };
	const { browserContextId } = targetInfo;
	await browser.call("Browser.grantPermissions", { origin, browserContextId, permissions: ["notifications"] });
}

async function makeSession({ server, as }: OpenedPage) {
	const made = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: as.person } as const;
		const workspace = await things.pi({}, ctx);
		return makeWorkspace(things, SessionWorkspace, { workspace, name: "Fix login", input: {}, by }, ctx);
	}, context);
	return sessionOf(made.workspace);
}

/**
 * Hands a push to the service worker, as the browser does once it decrypted it. DevTools tells the registrations' ids,
 * small numbers, only in an event the test can't hear, so each is tried: Pi's own worker takes no push.
 */
async function deliver(browser: Browser, origin: string, notification: Shown): Promise<void> {
	await browser.call("ServiceWorker.enable");
	const data = JSON.stringify({ web_push: 8030, notification });
	for (let id = 0; id < 10; id++)
		await browser.call("ServiceWorker.deliverPushMessage", { origin, registrationId: String(id), data });
}
