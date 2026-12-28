// A real Pi with the plugin and one session, whose agent answers from a script; people act as signed in on a device.
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Host as ChordHost,
	type Ctx,
	BACKGROUND_CONTEXT as context,
	createHost,
	type PersonId,
	type PiRoamPrincipal,
	type Preference,
	type SessionId,
	sessionOf,
	until,
	uuidv7,
	Workspace,
	webSocketLink,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { InputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { makeWorkspace, Things, WebSocket } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { AgentConversation, ROOT_MAIN, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import type { Notification } from "../contract.server.ts";
import { Pager } from "../contract.server.ts";
import { Devices } from "../core/devices.ts";
import { MyDevices } from "../own.ts";
import type { Host } from "../spec/schemas.ts";
import { Bells } from "../types/bells.ts";
import type { TestBrowser } from "./push-services.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** A copy of the plugin without its development packages: a Pi refuses a plugin folder that holds the Pi itself. */
export const PLUGIN = mkdtempSync(join(tmpdir(), "pi-roam-pager-plugin-"));
cpSync(ROOT, PLUGIN, { recursive: true, filter: (path) => path !== join(ROOT, "node_modules") });
process.on("exit", () => rmSync(PLUGIN, { recursive: true, force: true }));

type PersonPrincipal = Extract<PiRoamPrincipal, { kind: "person" }>;
/** A person on one device, with that device's token. */
export type SignedIn = { readonly principal: Required<PersonPrincipal>; readonly token: string };

export type World = {
	server: TestServer;
	readonly owner: PagePerson;
	readonly session: SessionId;
	/** Models that answer from the script. */
	readonly provider: ProviderId;
};

export async function startWorld(script: readonly string[], others: readonly string[] = []): Promise<World> {
	const server = await testServer({ plugins: [PLUGIN, TEST_MODEL_PROVIDER, ...others] }, context);
	try {
		const owner = await machineOwner(server, context);
		return { server, owner, ...(await makeSession(server, owner, script)) };
	} catch (error) {
		await server.close(context);
		throw error;
	}
}

/** A session whose agent answers from `script`, by models of `providerOf`. */
export const makeSession = (
	server: TestServer,
	owner: PagePerson,
	script: readonly string[],
	{ name = "Fix the tests", providerOf = testModelProvider } = {},
) =>
	server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const workspace = await things.pi({}, ctx);
		const provider = await providerOf(server, { workspace, by: owner, script }, context);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const by = { kind: "person", person: owner.person } as const;
		const made = await makeWorkspace(things, SessionWorkspace, { workspace, name, input: { model }, by }, ctx);
		return { session: sessionOf(made.workspace), provider };
	}, context);

/** Runs `fn` as the server. */
export const asServer = <T>({ server }: World, fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	server.host.root(fn, context);

/** Waits until everything notified so far is sent or given up, and stored as that. */
export const sent = ({ server }: World) => until(server.host.activity, ({ jobs }) => jobs === 0, context);

/** Restarts the Pi, by default once everything is sent. `sending`: while it still sends. */
export async function restart(world: World, sending?: "sending"): Promise<void> {
	if (sending === undefined) await sent(world);
	world.server = await world.server.restart(context);
	// A Pi has started before its plugins' objects have: what is still to send goes on once this one is there.
	await asServer(world, (ctx) => ctx.get(Pager, {}));
}

/** `who` signed in on one more device. */
export async function signIn(world: World, who: PagePerson): Promise<SignedIn> {
	const { person, name } = who;
	const issued = await asServer(world, async (ctx) =>
		(await ctx.get(SignIns, {})).issue(
			{ person, name, provider: "test", subject: person, label: "Safari · iPhone", kind: "browser" },
			ctx,
		),
	);
	return { principal: { kind: "person", person, name, signIn: issued.signIn }, token: issued.token };
}

/** Gives `who` a role in the session, or takes it. */
export async function showSession(
	world: World,
	who: PagePerson,
	role: "viewer" | "participant" | "none",
): Promise<void> {
	const things = await thingsStore(world.server.host, context);
	const party = { kind: "person", person: who.person } as const;
	const by = { kind: "system", as: "owner" } as const;
	await things.setRole({ workspace: world.session, party, role, source: { kind: "manual" }, by }, context);
}

/** A new device of `who`, turned on as its page does. */
export async function turnOn(world: World, who: PagePerson, browser: TestBrowser, host?: Host): Promise<SignedIn> {
	const signedIn = await signIn(world, who);
	await register(world, signedIn, browser, host);
	return signedIn;
}

export async function register(world: World, who: SignedIn, { address }: TestBrowser, host?: Host): Promise<void> {
	await onPage(world, who, async (ctx) => {
		await (await ctx.get(MyDevices, {})).register({ address, ...(host === undefined ? {} : { host }) }, ctx);
	});
}

/** Runs `fn` as a page of `who` does: over a link of its own, signed in with the device's token. */
export async function onPage<T>(
	{ server }: World,
	{ token }: SignedIn,
	fn: (ctx: Ctx<PiRoamPrincipal>, page: ChordHost<PiRoamPrincipal>) => Promise<T>,
) {
	const socket = new WebSocket(`ws://127.0.0.1:${server.port}/chord`, {
		headers: { authorization: `Bearer ${token}` },
	});
	const page = createHost<PiRoamPrincipal>({ onError: (error) => console.error("page:", error) });
	page.connect(webSocketLink(socket), { principal: { kind: "server" } }, context);
	try {
		await page.load([], context);
		return await page.root((ctx) => fn(ctx, page), context);
	} finally {
		await page.close(context);
	}
}

/** The person of `who` chooses, as in their settings. */
export const prefer = <T extends Preference["default"]>(world: World, who: SignedIn, of: Preference<T>, value: T) =>
	onPage(world, who, async (ctx) =>
		(await ctx.get(MyPreferences, { key: of.name })).set({ version: of.version, value }, ctx),
	);

/** The sign-ins with a device on, by person. */
export const devicesOf = (world: World) => asServer(world, async (ctx) => (await ctx.get(Devices, {})).byPerson.value);

export async function forgetDevices(world: World): Promise<void> {
	await asServer(world, async (ctx) => {
		const devices = await ctx.get(Devices, {});
		await devices.forget({ persons: Object.keys(devices.byPerson.value) as PersonId[] }, ctx);
	});
}

export const notify = (world: World, notification: Notification) =>
	asServer(world, async (ctx) => (await ctx.get(Pager, {})).notify(notification, ctx));

/** An answer that works until it is `open`ed. */
export function gate(name: string): { readonly answer: string; open(): void } {
	const file = join(PLUGIN, `gate-${name}`);
	rmSync(file, { force: true });
	const command = `while [ ! -e ${file} ]; do sleep 0.02; done`;
	return { answer: callAnswer("bash", { command }), open: () => writeFileSync(file, "") };
}

/** Waits until the session's agent works, failed or does nothing. */
export const becomes = (world: World, wanted: "working" | "failed" | "none") =>
	asServer(world, async (ctx) => {
		const { activity } = await ctx.get(Workspace, { workspace: world.session });
		await until(activity!, ({ attention }) => attention === wanted, ctx);
	});

/**
 * Does `work` and waits until its end is dealt with and everyone was told: then the bell of someone who isn't here is
 * gone.
 */
export async function ended(world: World, work: () => Promise<unknown>): Promise<void> {
	const { session } = world;
	const nobody = "nobody" as PersonId;
	await asServer(world, async (ctx) => (await ctx.get(Bells, {})).press({ session, person: nobody }, ctx));
	await work();
	await asServer(world, async (ctx) => {
		const { bySession } = await ctx.get(Bells, {});
		await until(bySession, (by) => by[session]?.includes(nobody) !== true, ctx);
	});
	await sent(world);
}

/** Server code puts an input by `author` in front of the session's agent. */
export const send = (world: World, author: InputAuthor) =>
	asServer(world, async (ctx) => {
		const control = await ctx.get(SessionControl, { session: world.session });
		await control.send({ text: "Go on", author, requestId: uuidv7() }, ctx);
	});

/** The owner writes to the session's agent, which answers with the script's next line. */
export const ask = ({ server, owner, session }: World) =>
	server.host.root(
		async (ctx) => {
			const held = await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN });
			await withTicks(held, "send")!.submit({ parts: ["Go on"], whenBusy: "followUp", requestId: uuidv7() }, ctx);
		},
		context,
		{ principal: owner },
	);
