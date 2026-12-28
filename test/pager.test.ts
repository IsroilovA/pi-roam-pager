// Turning devices on, and who is notified: one address per sign-in, only browsers' push services, only living sign-ins
// of people who may see it, where the place wants it, and nobody who looks at it. One Pi for the file; each case turns
// its own devices on.
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	epochNow,
	type PersonId,
	type ThingId,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import { makeThing, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { SessionPresence } from "@earendil-works/pi-roam/v1/sessions";
import { person, refused, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { type Notification, Pager } from "../contract.server.ts";
import { SettingsKind } from "../core/place-settings.ts";
import { handOver } from "../core/push/push-service.ts";
import { ShowText } from "../core/show-text.ts";
import { Watching } from "../core/watching.ts";
import { MyDevices, type PushAddress, VisiblePage } from "../own.ts";
import { APPLE, type PushServices, pushServices, type TestBrowser, testBrowser } from "./push-services.ts";
import {
	asServer,
	devicesOf,
	forgetDevices,
	notify,
	onPage,
	register,
	sent,
	showSession,
	signIn,
	startWorld,
	turnOn,
	type World,
} from "./world.ts";

let services: PushServices;
let world: World;
before(async () => {
	world = await startWorld(["Unused."]);
});
after(() => world?.server.close(context));
beforeEach(() => {
	services = pushServices();
});
afterEach(async () => {
	services.close();
	await forgetDevices(world);
	assert.deepEqual(world.server.errors, []);
});

const said = (): Notification => ({
	type: "aisroilov.pager.failed",
	audience: { kind: "session", session: world.session },
	message: "No model.",
});

/** Notifies and answers which browsers got it, once every push is out. */
async function told(notification: Notification, browsers: readonly TestBrowser[]): Promise<string[]> {
	const from = services.pushes.length;
	await notify(world, notification);
	await sent(world);
	const endpoints = services.pushes.slice(from).map(({ endpoint }) => endpoint);
	return browsers.filter(({ address }) => endpoints.includes(address.endpoint)).map(({ name }) => name);
}

/** The refusal of a page's call, whose text must not repeat what was sent. */
async function refusedAddress(address: PushAddress): Promise<void> {
	const owner = await signIn(world, world.owner);
	await assert.rejects(
		register(world, owner, { ...testBrowser("x"), address }),
		(error: Error & { code?: string }) => {
			assert.equal(error.code, "invalid", address.endpoint);
			assert.doesNotMatch(String(error.stack), /secret/);
			return true;
		},
	);
}

it("keeps one address per sign-in, and gives an address to the last sign-in that registered it", async () => {
	const [old, newer, tablet] = [testBrowser("old"), testBrowser("newer"), testBrowser("tablet")];
	const phone = await turnOn(world, world.owner, old);
	await register(world, phone, newer);
	await turnOn(world, world.owner, tablet);
	assert.deepEqual(await told(said(), [old, newer, tablet]), ["newer", "tablet"]);
	const again = await turnOn(world, world.owner, tablet);
	assert.deepEqual(
		(await devicesOf(world))[world.owner.person]?.map(({ signIn }) => signIn).toSorted(),
		[phone, again].map(({ principal }) => principal.signIn).toSorted(),
	);
});

it("takes every browser's push service, and no other address", async () => {
	const { address } = testBrowser("one");
	const good = [
		"https://fcm.googleapis.com/fcm/send/",
		APPLE,
		"https://updates.push.services.mozilla.com/wpush/v2/",
		"https://wns2.notify.windows.com/w/?token=",
	];
	const browsers = good.map((service, index) => testBrowser(String(index), service));
	for (const browser of browsers) await turnOn(world, world.owner, browser);
	assert.deepEqual(await told(said(), browsers), ["0", "1", "2", "3"]);
	for (const { headers, endpoint } of services.pushes) {
		const [, claims = ""] = (headers.get("authorization") ?? "").split(".");
		assert.equal(JSON.parse(Buffer.from(claims, "base64url").toString()).aud, new URL(endpoint).origin);
	}
	for (const endpoint of [
		"http://fcm.googleapis.com/fcm/send/secret",
		"https://fcm.googleapis.com",
		"https://fcm.googleapis.com:8443/secret",
		"https://fcm.googleapis.com.example.com/secret",
		"https://fcm.googleapis.com@127.0.0.1/secret",
		"https://127.0.0.1/secret",
		"https://127.0.0.1/secret.push.apple.com/",
		"https://evilpush.apple.com/secret",
		"https://push.apple.com/secret",
		"https://fcm.googleapis.com/secret\nX: 1",
	])
		await refusedAddress({ ...address, endpoint });
	await refusedAddress({ ...address, auth: "short" });
	const inside = { ...address, endpoint: "https://127.0.0.1/secret" };
	await asServer(world, (ctx) =>
		assert.rejects(handOver(inside, "{}", { authorization: "", topic: "" }, ctx), /not the address of/),
	);
});

it("lets a person see, remove and test only their own devices", async () => {
	const [mine, anns] = [testBrowser("mine"), testBrowser("anns")];
	const ann = await person(world.server, { name: "Ann" }, context);
	const own = await turnOn(world, world.owner, mine);
	const other = await turnOn(world, ann, anns);
	await onPage(world, own, async (ctx) => {
		const devices = await ctx.get(MyDevices, {});
		const { signIn } = own.principal;
		assert.deepEqual(
			devices.devices.value.map((row) => [row.signIn, row.label]),
			[[signIn, "Safari · iPhone"]],
		);
		await refused(devices.remove({ signIn: other.principal.signIn }, ctx), "invalid");
		await refused(devices.test({ signIn: other.principal.signIn }, ctx), "invalid");
		await devices.test({ signIn }, ctx);
		assert.equal(mine.shown(services)[0]?.body, "Notifications work.");
		services.answer(mine.address.endpoint, 403);
		await assert.rejects(devices.test({ signIn }, ctx), /HTTP 403/);
		services.answer(mine.address.endpoint, 410);
		await assert.rejects(devices.test({ signIn }, ctx), /gone/);
		await until(devices.devices, (rows) => rows.length === 0, ctx);
	});
	await refused(
		world.server.host.root(
			async (ctx) => (await ctx.get(MyDevices, {})).register({ address: mine.address }, ctx),
			context,
			{
				principal: { kind: "worker", session: world.session },
			},
		),
		"forbidden",
	);
});

it("tells only people who may see the session", async () => {
	const [owners, anns] = [testBrowser("owner"), testBrowser("ann")];
	const ann = await person(world.server, { name: "Ann" }, context);
	await turnOn(world, world.owner, owners);
	await turnOn(world, ann, anns);
	assert.deepEqual(await told(said(), [owners, anns]), ["owner"]);
	await showSession(world, ann, "viewer");
	assert.deepEqual(await told(said(), [owners, anns]), ["owner", "ann"]);
});

it("forgets a device whose sign-in ended or whose address is gone, keeps one that was refused", async () => {
	const [lost, gone, unknown, redirected] = [
		testBrowser("lost"),
		testBrowser("gone"),
		testBrowser("unknown"),
		testBrowser("redirected"),
	];
	const all = [lost, gone, unknown, redirected];
	const { principal } = await turnOn(world, world.owner, lost);
	await asServer(world, async (ctx) =>
		(await ctx.get(SignIns, {})).revoke({ person: principal.person, signIn: principal.signIn }, ctx),
	);
	for (const [browser, status] of [
		[gone, 410],
		[unknown, 404],
		[redirected, 302],
	] as const) {
		services.answer(browser.address.endpoint, status);
		await turnOn(world, world.owner, browser);
	}
	assert.deepEqual(await told(said(), all), ["gone", "unknown", "redirected"]);
	assert.deepEqual(await told(said(), all), ["redirected"]);
});

it("tries again after a temporary failure (slow)", async () => {
	const phone = testBrowser("phone");
	await turnOn(world, world.owner, phone);
	services.answer(phone.address.endpoint, 503);
	await notify(world, said());
	await services.received(1);
	services.answer(phone.address.endpoint, 201);
	await sent(world);
	assert.equal(phone.shown(services).length, 2);
});

it("tells a tag once per time, and nothing old", async () => {
	const phone = testBrowser("phone");
	await turnOn(world, world.owner, phone);
	const at = epochNow();
	const tagged = { ...said(), tag: "build", at };
	assert.deepEqual(await told(tagged, [phone]), ["phone"]);
	assert.deepEqual(await told(tagged, [phone]), []);
	assert.deepEqual(await told({ ...tagged, at: (at - 1) as typeof at }, [phone]), []);
	assert.deepEqual(await told({ ...tagged, at: (at + 1) as typeof at }, [phone]), ["phone"]);
	assert.deepEqual(await told({ ...said(), at: (at - 61 * 60_000) as typeof at }, [phone]), []);
});

it("tells nobody about a session they look at, on any device, and takes the earlier ones away", async () => {
	const phone = testBrowser("phone");
	await turnOn(world, world.owner, phone);
	const desktop = await signIn(world, world.owner);
	const { session } = world;
	await onPage(world, desktop, async (ctx) => {
		await ctx.get(SessionPresence, { session });
		assert.deepEqual(await told(said(), [phone]), ["phone"], "the page is not visible");
		await ctx.get(VisiblePage, {});
		const { watched } = await ctx.get(MyDevices, {});
		assert.deepEqual(await until(watched, (places) => places.length > 0, ctx), [session]);
		assert.deepEqual(await told(said(), [phone]), []);
		assert.deepEqual(
			await told({ ...said(), audience: { kind: "people", people: [world.owner.person], place: session } }, [phone]),
			[],
		);
	});
	await asServer(world, async (ctx) =>
		until((await ctx.get(Watching, {})).byPerson, (by) => Object.keys(by).length === 0, ctx),
	);
	assert.deepEqual(await told(said(), [phone]), ["phone"]);
});

it("names the Pi and leads through the app where the page around it notifies, and only there", async () => {
	const phone = testBrowser("phone");
	const opens = "https://app.example.com/?show=";
	const own = await turnOn(world, world.owner, phone, { name: "Mac", opens });
	await told({ ...said(), title: "Which key?" }, [phone]);
	await register(world, own, phone, { name: "Laptop", opens });
	await told(said(), [phone]);
	await register(world, own, phone);
	await told(said(), [phone]);
	const page = `http://127.0.0.1:${world.server.port}/at/w/${world.session}`;
	assert.deepEqual(
		phone.shown(services).map(({ title, navigate }) => [title, navigate]),
		[
			["Mac · Fix the tests: Which key?", opens + encodeURIComponent(page)],
			["Laptop · Fix the tests", opens + encodeURIComponent(page)],
			["Fix the tests", page],
		],
	);
	await assert.rejects(register(world, own, phone, { name: "Mac", opens: "javascript:alert(1)" }), /opens/);
});

it("takes back what is over, from everyone who was told or from some", async () => {
	const phone = testBrowser("phone");
	const own = await turnOn(world, world.owner, phone);
	const tagged = { ...said(), tag: "build", at: epochNow() };
	await told(tagged, [phone]);
	const clear = (people?: PersonId[]) =>
		asServer(world, async (ctx) => {
			const args = { type: said().type, tag: "build", ...(people === undefined ? {} : { people }) };
			return (await ctx.get(Pager, {})).clear(args, ctx);
		});
	await onPage(world, own, async (ctx) => {
		const heard: string[] = [];
		const twice = Promise.withResolvers<void>();
		await (await ctx.get(MyDevices, {})).cleared.on(({ value }) => {
			if (heard.push(value.tag) === 2) twice.resolve();
		}, ctx);
		await clear([]);
		await clear([world.owner.person]);
		await clear();
		await twice.promise;
		assert.deepEqual(heard, ["aisroilov.pager:build", "aisroilov.pager:build"]);
	});
});

it("leaves the text out for a person who hides it, on all their devices", async () => {
	const phone = testBrowser("phone");
	const own = await turnOn(world, world.owner, phone);
	const show = (value: boolean) =>
		onPage(world, own, async (ctx) =>
			(await ctx.get(MyPreferences, { key: ShowText.name })).set({ version: 1, value }, ctx),
		);
	const asked = { ...said(), title: "Which key?" };
	await told(asked, [phone]);
	await show(false);
	await told(asked, [phone]);
	await show(true);
	assert.deepEqual(
		phone.shown(services).map(({ title, body }) => [title, body]),
		[
			["Fix the tests: Which key?", "No model."],
			["Fix the tests", "Failed"],
		],
	);
});

it("lets the nearest switches decide, and tells nobody where they are disabled", async () => {
	const phone = testBrowser("phone");
	await turnOn(world, world.owner, phone);
	const { session, owner } = world;
	const whole: Notification = { ...said(), audience: { kind: "people", people: [owner.person] } };
	const { thing } = await asServer(world, async (ctx) =>
		makeThing(
			await ctx.get(Things, {}),
			SettingsKind,
			{
				workspace: session,
				name: "Notifications",
				input: { changed: {} },
				by: { kind: "person", person: owner.person },
			},
			ctx,
		),
	);
	const change = (type: string, on: boolean) =>
		world.server.host.root(
			async (ctx) => {
				const settings = withTicks(await ctx.get(SettingsKind.contract, { workspace: session, thing }), "edit");
				return settings?.switchType({ type, on }, ctx);
			},
			context,
			{ principal: owner },
		);
	assert.deepEqual(await change("aisroilov.pager.finished-for-agent", true), {
		"aisroilov.pager.finished-for-agent": true,
	});
	assert.deepEqual(await change("aisroilov.pager.finished-for-agent", false), {}, "the default is not stored");
	await refused(change("example.unknown", true), "invalid");
	assert.deepEqual(await told(said(), [phone]), ["phone"]);
	assert.deepEqual(await change("aisroilov.pager.failed", false), { "aisroilov.pager.failed": false });
	assert.deepEqual(await told(said(), [phone]), []);
	assert.deepEqual(await told(whole, [phone]), ["phone"], "the session's switches are its own");

	const things = await thingsStore(world.server.host, context);
	await things.remove({ workspace: session, thing }, context);
	assert.deepEqual(await told(said(), [phone]), ["phone"]);
	const above = await asServer(
		world,
		async (ctx) => (await ctx.get(OneThing, { kind: SettingsKind.name })).thing.value,
	);
	const item = { kind: "thing", thing: above as ThingId } as const;
	const disable = (shown?: false) =>
		things.setSwitch({ workspace: session, item, ...(shown === undefined ? {} : { shown }) }, context);
	await disable(false);
	assert.deepEqual(await told(said(), [phone]), []);
	await disable();
});
