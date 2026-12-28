// Pager in a frame, on a whole Pi in a real browser. The page around it is a small app of the test's own, which knows of
// Pager only what `spec/` says.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	SHOTS,
} from "@earendil-works/pi-roam/v1/testing";
import { Pager } from "../contract.server.ts";
import { Devices } from "../core/devices.ts";
import { pushServices, testBrowser } from "./push-services.ts";
import { testHost } from "./test-host.ts";
import { PLUGIN } from "./world.ts";

const FRAMED = fileURLToPath(new URL("framed", import.meta.url));
const MINE = "/?modal=pi.chrome.me/notifications";
const ON = `document.querySelector("[data-pager-test]:enabled") !== null`;
const OFF = `document.querySelector("[data-pager-here][data-unchecked]") !== null`;

type Hosted = OpenedPage & {
	/** Shows the Pi's `path` in the host's frame. `before`: a script of the host's page, before the frame loads. */
	show(path: string, before?: string): Promise<void>;
	/** What `expression` is in the frame. */
	inFrame<T>(expression: string): Promise<T>;
	/** Waits until it is true there. */
	until(expression: string): Promise<void>;
	/** Presses `selector` there, as a person does. */
	press(selector: string): Promise<void>;
	/** The kinds of what the host heard, but the page's hellos. */
	heard(): Promise<string[]>;
	/** The devices as the server has them. */
	devices(): Promise<unknown[]>;
};

async function hosted(viewport: typeof DESKTOP, colorScheme: "light" | "dark", test: (page: Hosted) => Promise<void>) {
	const device = testBrowser("hosted");
	const services = pushServices();
	const host = await testHost(device.address);
	const page = await openPage({ plugins: [PLUGIN, FRAMED], as: owner, viewport, colorScheme }, context);
	const { browser, server, origin } = page;
	const inFrame = async <T>(expression: string): Promise<T> => {
		// Casts: DevTools' answers.
		const { frameTree } = (await browser.call("Page.getFrameTree")) as {
			frameTree: { childFrames?: { frame: { id: string } }[] };
		};
		const frameId = frameTree.childFrames?.[0]?.frame.id;
		const world = (await browser.call("Page.createIsolatedWorld", { frameId })) as { executionContextId: number };
		const { result } = (await browser.call("Runtime.evaluate", {
			expression,
			contextId: world.executionContextId,
			returnByValue: true,
			awaitPromise: true,
		})) as { result: { value: T } };
		return result.value;
	};
	const until = async (expression: string) => {
		while (!(await inFrame(expression).catch(() => false))) await new Promise((resolve) => setTimeout(resolve, 50));
	};
	try {
		await browser.call("Network.enable");
		const { host: at } = new URL(origin);
		await browser.call("Network.setExtraHTTPHeaders", {
			headers: { "x-forwarded-host": at, "x-test-framer": host.origin },
		});
		await test({
			...page,
			inFrame,
			until,
			show: async (path, before = "") => {
				await browser.open(`${host.origin}/?${new URLSearchParams({ pi: origin })}`);
				await browser.evaluate(`${before}; frame.src = ${JSON.stringify(origin + path)}; undefined`);
			},
			press: async (selector) => {
				const at = `document.querySelector(${JSON.stringify(selector)})`;
				await until(`${at} !== null`);
				const { x, y } = await inFrame<{ x: number; y: number }>(
					`(() => { const { x, y, width, height } = ${at}.getBoundingClientRect(); return { x: x + width / 2, y: y + height / 2 }; })()`,
				);
				for (const type of ["mousePressed", "mouseReleased"])
					await browser.call("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
			},
			heard: async () =>
				(await browser.evaluate<{ kind: string }[]>("heard"))
					.map(({ kind }) => kind)
					.filter((kind) => kind !== "hello"),
			devices: () =>
				server.host.root(async (ctx) => {
					const devices = await ctx.get(Devices, {});
					const rows = Object.values(devices.byPerson.value).flat();
					return Promise.all(rows.map(async ({ signIn }) => (await devices.get({ signIn }, ctx))?.host));
				}, context),
		});
		assert.deepEqual([browser.errors, server.errors], [[], []]);
	} finally {
		await page.close(context);
		host.close();
		services.close();
	}
}

for (const [name, viewport, colorScheme] of [
	["desktop", DESKTOP, "light"],
	["phone", PHONE, "dark"],
] as const)
	it(`turns on, off and on again through the page around it (${name})`, { skip: BROWSER_SKIP }, () =>
		hosted(viewport, colorScheme, async ({ browser, origin, server, show, press, until, heard, devices }) => {
			await show(MINE);
			await until(OFF);
			assert.deepEqual(await heard(), [], "nothing is asked before the press");
			await press("[data-pager-here]");
			await until(ON);
			await browser.screenshot(join(SHOTS, `pi-notificationsed-${name}.png`));
			assert.equal(await browser.evaluate(`heard.find(({ kind }) => kind === "turnOn").inPress`), true);
			const opens = `${new URL(await browser.evaluate<string>("location.href")).origin}/?show=`;
			assert.deepEqual(await devices(), [{ name: "Mac", opens }]);

			await press("[data-pager-here]");
			await until(OFF);
			assert.equal((await heard()).at(-1), "turnOff");
			assert.deepEqual(await devices(), []);
			await press("[data-pager-here]");
			await until(ON);

			// Another name and a new start: the page tells both again, and asks nobody.
			await show("/", `host.name = "Laptop"; host.standing = "allowed"`);
			await browser.wait(`heard.some(({ kind }) => kind === "turnOn")`);
			assert.equal(await browser.evaluate(`heard.find(({ kind }) => kind === "turnOn").inPress`), false);
			while (JSON.stringify(await devices()) !== JSON.stringify([{ name: "Laptop", opens }]))
				await new Promise((resolve) => setTimeout(resolve, 50));

			await server.host.root(
				async (ctx) =>
					(await ctx.get(Pager, {})).notify(
						{
							type: "aisroilov.pager.failed",
							audience: {
								kind: "people",
								people: Object.keys((await ctx.get(Devices, {})).byPerson.value) as never,
							},
							tag: "build",
						},
						ctx,
					),
				context,
			);
			await server.host.root(
				async (ctx) => (await ctx.get(Pager, {})).clear({ type: "aisroilov.pager.failed", tag: "build" }, ctx),
				context,
			);
			await browser.wait(`heard.some(({ kind }) => kind === "takeAway")`);
			assert.deepEqual(await browser.evaluate(`heard.find(({ kind }) => kind === "takeAway").over`), {
				tag: "aisroilov.pager:build",
			});

			// The same browser at the Pi's own address: there it is another device's.
			await browser.open(origin + MINE);
			await browser.wait(`document.querySelector("[data-pager-others]") !== null`);
			assert.equal(await browser.evaluate(ON), false);
			assert.deepEqual(await devices(), [{ name: "Laptop", opens }]);
		}),
	);

it("says why it stayed off, and what is in the way", { skip: BROWSER_SKIP }, () =>
	hosted(PHONE, "light", async ({ show, press, until, browser, devices }) => {
		const says = (text: string) => `document.body.innerText.includes(${JSON.stringify(text)})`;
		await show(MINE, `answers = "dismissed"`);
		await press("[data-pager-here]");
		await until(says("Allow notifications when your browser asks."));
		await browser.evaluate(`answers = "denied"; undefined`);
		await press("[data-pager-here]");
		await until(`document.querySelector("[data-pager-why]")?.dataset.pagerWhy === "denied"`);
		await browser.screenshot(join(SHOTS, "pi-notificationsed-denied.png"));
		// Allowed again in the browser's settings: the host says so by itself.
		await browser.evaluate(`host.standing = "notAsked"; hello(); undefined`);
		await until(OFF);
		assert.deepEqual(await devices(), []);
	}),
);

it("goes by its parent alone, at the first one's origin", { skip: BROWSER_SKIP }, () =>
	hosted(DESKTOP, "light", async ({ show, until, inFrame, browser }) => {
		const why = `document.querySelector("[data-pager-why]")?.dataset.pagerWhy`;
		await show(MINE, `answers = "silent"`);
		await until(`${why} === "inFrame"`);
		// Neither one whose taps lead elsewhere, nor another window.
		await browser.evaluate(`host.opens = "https://evil.example/?show="; hello();
			host.opens = location.origin + "/?show=";
			const other = document.body.appendChild(document.createElement("iframe"));
			other.contentWindow.eval("(to, origin, data) => to.postMessage(data, origin)")(
				frame.contentWindow, new URL(pi).origin, { channel: "pi-notifications", message: { version: 1, kind: "hello", ...host } });
			undefined`);
		await new Promise((resolve) => setTimeout(resolve, 300));
		assert.equal(await inFrame(why), "inFrame");
		await browser.evaluate("hello(); undefined");
		await until(OFF);
	}),
);
