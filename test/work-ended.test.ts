// How an agent's work ends on a real Pi, all the way to the device: who is told, once each, over restarts and reloads.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createPublicKey, verify } from "node:crypto";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { fileURLToPath } from "node:url";
import {
	callerKeyOf,
	BACKGROUND_CONTEXT as context,
	Request,
	RequestInbox,
	sleep,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { InputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { makeThing, ServerRuntime, SessionAccess, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, ROOT_MAIN, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, ids, person as makePerson, type PagePerson, refused } from "@earendil-works/pi-roam/v1/testing";
import { VapidKeys } from "../core/push/vapid-keys.ts";
import { TypeSwitches } from "../core/type-switches.ts";
import { Bell } from "../own.ts";
import { pagerPlugin } from "../plugin.ts";
import { Bells } from "../types/bells.ts";
import { NeedsYou } from "../types/needs-you.ts";
import { Failed, Finished } from "../types/work-ended.ts";
import { type PushServices, pushServices, type TestBrowser, testBrowser } from "./push-services.ts";
import { SLOW_MODELS, slowModelProvider } from "./slow-models.ts";
import {
	ask,
	asServer,
	becomes,
	ended,
	gate,
	makeSession,
	onPage,
	prefer,
	restart,
	type SignedIn,
	send,
	sent,
	showSession,
	startWorld,
	turnOn,
	type World,
} from "./world.ts";

const EVERY_FINISH = { [Finished.name]: true };
const NO_REQUESTS = { [NeedsYou.name]: false };
/** Hangs until someone stops it. */
const HANGS = callAnswer("codemode", { code: "for (;;);" });
const QUESTION = callAnswer("codemode", {
	code: 'return await tools.pi__things__workspace__ask({ question: "Which branch?" });',
});

const agent: InputAuthor = { kind: "agent", session: ids.session("other"), name: "Coordinator" };
const timer: InputAuthor = { kind: "plugin", plugin: ids.plugin("example.timer"), name: "Timer" };
const subagent: InputAuthor = {
	kind: "subagent",
	conversation: ids.conversation("2"),
	name: "Helper",
	outcome: "answered",
};

let services: PushServices;
let world: World;
let browser: TestBrowser;
let device: SignedIn;
beforeEach(() => {
	services = pushServices();
	browser = testBrowser("one");
});
afterEach(async () => {
	await world?.server.close(context);
	services.close();
});

/** A Pi whose agent answers from `script`; its owner has a device and wants to know of `types`. */
async function start(script: readonly string[], types = {}, others: readonly string[] = []): Promise<void> {
	world = await startWorld(script, others);
	device = await turnOn(world, world.owner, browser);
	await prefer(world, device, TypeSwitches, types);
}

/** Someone else in the session, with a device. */
async function join(name: string, types = {}) {
	const who = await makePerson(world.server, { name }, context);
	await showSession(world, who, "participant");
	const theirs = testBrowser(name);
	const signedIn = await turnOn(world, who, theirs);
	await prefer(world, signedIn, TypeSwitches, types);
	return { who, browser: theirs, device: signedIn, author: authorOf(who) };
}

const authorOf = ({ person, name }: PagePerson): InputAuthor => ({ kind: "person", person, name });
const bodies = (of = browser) => of.shown(services).map(({ body }) => body);
const press = (on: boolean, who = device) =>
	onPage(world, who, async (ctx) => (await ctx.get(Bell, { session: world.session })).press({ on }, ctx));
const isOn = (who = device) =>
	onPage(world, who, async (ctx) => (await ctx.get(Bell, { session: world.session })).on.value);
const stop = (of = world) =>
	asServer(of, async (ctx) => {
		const { stopped } = await (await ctx.get(SessionControl, { session: of.session })).stop({}, ctx);
		assert.ok(stopped, "it worked until now");
	});
const publicKey = () =>
	asServer(world, async (ctx) => until((await ctx.get(VapidKeys, {})).publicKey, (key) => key !== "", ctx));
async function switchPlugin(on: boolean): Promise<void> {
	const runtime = await world.server.host.registry(ServerRuntime, context);
	const plugins = [ids.plugin(pagerPlugin.name)];
	await runtime.value.plugins.change({ kind: "switch", request: { plugins, on } }, context);
}

/** Waits for a request in the owner's Inbox. */
const asked = () =>
	asOwner(async (ctx) => {
		const inbox = await ctx.get(RequestInbox, {});
		for (;;) {
			const [row] = (await inbox.actionablePage({ limit: 1 }, ctx)).rows;
			if (row !== undefined) return row.request;
			await sleep(20, ctx);
		}
	});
const reply = (request: Awaited<ReturnType<typeof asked>>, answer: { text: string } | { allow: boolean }) =>
	asOwner(async (ctx) => {
		await withTicks(await ctx.get(Request, { request }), "respond")!.answer({ answer }, ctx);
	});
const asOwner = <T>(fn: Parameters<typeof world.server.host.root<T>>[0]) =>
	world.server.host.root(fn, context, { principal: world.owner });

describe("finished", () => {
	it("pushes the answer to the device, encrypted and signed with the Pi's key", async () => {
		await start(["The **tests** pass now."], EVERY_FINISH);
		await ask(world);
		const [push] = await services.received(1);
		assert.ok(push);
		const url = `http://127.0.0.1:${world.server.port}/at/w/${world.session}`;
		const tag = `aisroilov.pager:${world.session}`;
		assert.deepEqual(browser.shown(services), [
			{
				title: "Fix the tests",
				body: "The tests pass now.",
				navigate: url,
				tag,
				data: { tag, place: world.session },
			},
		]);
		assert.equal(push.redirect, "manual");
		assert.equal(push.headers.get("ttl"), "86400");
		assert.equal(push.headers.get("urgency"), "high");
		assert.match(push.headers.get("topic") ?? "", /^[\w-]{32}$/);
		assert.equal(push.headers.get("content-encoding"), "aes128gcm");
		const [, token = "", key = ""] = /^vapid t=(.+), k=(.+)$/.exec(push.headers.get("authorization") ?? "") ?? [];
		assert.equal(key, await publicKey());
		const [head, claims = "", signature = ""] = token.split(".");
		const { aud, sub } = JSON.parse(Buffer.from(claims, "base64url").toString());
		assert.deepEqual(
			{ aud, sub },
			{ aud: "https://fcm.googleapis.com", sub: "https://github.com/IsroilovA/pi-roam-pager" },
		);
		assert.ok(verify("sha256", Buffer.from(`${head}.${claims}`), keyOf(key), Buffer.from(signature, "base64url")));
		assert.deepEqual(world.server.errors, []);
	});

	it("tells each once, over a restart and a reload, also one that came while the plugin was off", async () => {
		await start(["First.", "Second.", "Third."], EVERY_FINISH);
		await ended(world, () => ask(world));
		const key = await publicKey();
		await restart(world);
		assert.equal(await publicKey(), key);
		await ended(world, () => ask(world));
		await switchPlugin(false);
		await ask(world);
		await answered("Third.");
		await switchPlugin(true);
		await services.received(3);
		await sent(world);
		assert.equal(await publicKey(), key);
		assert.deepEqual(bodies(), ["First.", "Second.", "Third."]);
		assert.deepEqual(world.server.errors, []);
	});

	it("sends again what a stopped Pi was still sending, but not once it is old", async () => {
		await start(["The tests pass now.", "Second answer.", "Third answer."], EVERY_FINISH);
		services.hang();
		await ask(world);
		await services.received(1);
		await restart(world, "sending");
		await services.received(2);
		assert.deepEqual(bodies(), ["The tests pass now.", "The tests pass now."]);

		services.hang();
		await ask(world);
		await services.received(3);
		const now = Date.now;
		const later = mock.method(Date, "now", () => now() + 2 * 60 * 60_000);
		await restart(world, "sending");
		await sent(world);
		later.mock.restore();
		await ask(world);
		await services.received(4);
		assert.deepEqual(bodies().slice(2), ["Second answer.", "Third answer."]);
	});

	it("tells the people who asked, and nobody for a schedule, a plugin or an agent", async () => {
		await start(["Done."], EVERY_FINISH);
		const ann = await join("ann", EVERY_FINISH);
		const told = async (...authors: readonly InputAuthor[]) => {
			const from = services.pushes.length;
			await ended(world, async () => {
				for (const author of authors) await send(world, author);
			});
			const endpoints = services.pushes.slice(from).map(({ endpoint }) => endpoint);
			return [browser, ann.browser].filter((of) => endpoints.includes(of.address.endpoint)).map(({ name }) => name);
		};
		assert.deepEqual(await told(authorOf(world.owner)), ["one"]);
		assert.deepEqual(await told(ann.author, agent), ["ann"]);
		assert.deepEqual(await told(timer), []);
		assert.deepEqual(await told(agent), []);
		assert.deepEqual(await told(subagent), [], "what Ann asked was done before");
	});

	it("tells everyone who asked while it worked, also in a run of over an hour (slow)", async () => {
		const last = gate("long");
		await start([callAnswer("bash", { command: "true" }), last.answer, "Done."], EVERY_FINISH);
		const ann = await join("ann", EVERY_FINISH);
		// For the Pi an hour ago is five seconds ago: Ann asked before that, Bob after it.
		const now = Date.now;
		const later = mock.method(Date, "now", () => now() + 60 * 60_000 - 5_000);
		try {
			await ended(world, async () => {
				await send(world, ann.author);
				await becomes(world, "working");
				await sleep(8_000, context);
				await send(world, authorOf(world.owner));
				last.open();
			});
		} finally {
			later.mock.restore();
		}
		assert.deepEqual([bodies(), bodies(ann.browser)], [["Done."], ["Done."]]);
	});

	it("tells of an end without words", async () => {
		await start([callAnswer("bash", { command: "true" }), ""], EVERY_FINISH);
		await ended(world, () => ask(world));
		assert.deepEqual(bodies(), ["Finished"]);
	});

	it("tells nobody of work someone stopped, in the middle of its words either", async () => {
		await start(["Unused."], EVERY_FINISH, [SLOW_MODELS]);
		const slow = ["word ".repeat(1_000)];
		world = { ...world, ...(await makeSession(world.server, world.owner, slow, { providerOf: slowModelProvider })) };
		await ended(world, async () => {
			await ask(world);
			await becomes(world, "working");
			await asServer(world, async (ctx) => {
				const { view } = await ctx.get(AgentConversation, { session: world.session, conversation: ROOT_MAIN });
				await until(view!, (now) => JSON.stringify(now).includes("word word"), ctx);
			});
			await stop();
		});
		assert.equal(services.pushes.length, 0);
	});

	it("waits for a subagent, and tells the end result", async () => {
		const spawn = 'return await tools.pi__subagents__tools__spawn({ name: "helper", task: "Count." });';
		await start([callAnswer("codemode", { code: spawn }), "Working on it.", "It counted 3."], EVERY_FINISH);
		await ended(world, () => ask(world));
		assert.deepEqual(bodies(), ["It counted 3."]);
	});

	it("tells of one session while the worker of another hangs", async () => {
		await start(["Mine is done."], EVERY_FINISH);
		const open = gate("stuck");
		const before = new Set(workers());
		const script = ["Ready.", open.answer, "Stuck is done."];
		const stuck = { ...world, ...(await makeSession(world.server, world.owner, script, { name: "Stuck" })) };
		await ended(stuck, () => send(stuck, timer));
		await ask(stuck);
		await becomes(stuck, "working");
		const [worker] = workers().filter((pid) => !before.has(pid));
		assert.ok(worker !== undefined);
		open.open();
		await becomes(stuck, "none");
		process.kill(worker, "SIGSTOP");
		try {
			await ask(world);
			await services.received(1);
			assert.deepEqual(bodies(), ["Mine is done."]);
		} finally {
			process.kill(worker, "SIGCONT");
		}
		await services.received(2);
		assert.deepEqual(bodies(), ["Mine is done.", "Stuck is done."]);
	});
});

describe("a request to a person", () => {
	it("holds the end back while it is open, for the bell too, whatever a subagent reports meanwhile", async () => {
		const first = gate("question");
		await start([first.answer, QUESTION, "I asked you.", "Noted.", "Merged."], { ...NO_REQUESTS, ...EVERY_FINISH });
		const ann = await join("ann", NO_REQUESTS);
		await ended(world, async () => {
			await ask(world);
			await becomes(world, "working");
			await press(true, ann.device);
			first.open();
			const request = await asked();
			await answered("I asked you.");
			await looked();
			await send(world, subagent);
			await answered("Noted.");
			await looked();
			assert.equal(services.pushes.length, 0);
			assert.equal(await isOn(ann.device), true);
			await reply(request, { text: "main" });
		});
		assert.deepEqual([bodies(), bodies(ann.browser)], [["Merged."], ["Merged."]]);
	});

	it("is over once a tool call was approved, which leaves no word of it in the conversation", async () => {
		const approvals = fileURLToPath(
			new URL("../node_modules/@earendil-works/pi-roam/docs/recipes/rc-approvals/", import.meta.url),
		);
		await start([callAnswer("bash", { command: "true" }), "Deployed."], { ...NO_REQUESTS, ...EVERY_FINISH }, [
			approvals,
		]);
		const ann = await join("ann", NO_REQUESTS);
		const { RulesKind } = await import(`${approvals}contract.ts`);
		await asServer(world, async (ctx) => {
			const input = { rules: "otherwise ask\n" };
			const by = { kind: "person", person: world.owner.person } as const;
			await makeThing(
				await ctx.get(Things, {}),
				RulesKind,
				{ workspace: world.session, name: "Rules", input, by },
				ctx,
			);
		});
		await ended(world, async () => {
			await ask(world);
			const request = await asked();
			await press(true, ann.device);
			await reply(request, { allow: true });
		});
		assert.deepEqual([bodies(), bodies(ann.browser)], [["Deployed."], ["Deployed."]]);
		assert.equal(await isOn(ann.device), false);
	});
});

describe("failed", () => {
	it("tells the last person who wrote, once each time, over a restart, and nobody before anyone did", async () => {
		await start(["All good now."], EVERY_FINISH);
		await setModel(null);
		await ended(world, () => send(world, timer));
		assert.equal(services.pushes.length, 0);
		await ended(world, () => ask(world));
		await restart(world);
		await ended(world, () => send(world, timer));
		assert.equal(services.pushes.length, 2, "also when a schedule asked since");
		await setModel("faux-1");
		// Its worker starts with the model.
		await restart(world);
		await ended(world, () => ask(world));
		const [first, second, third] = browser.shown(services);
		assert.match(first?.body ?? "", /model/i);
		assert.equal(second?.body, first?.body);
		assert.equal(third?.body, "All good now.");
	});

	it("rings the bell, also of someone who switched it off, and is one notification for who is told anyway", async () => {
		await start(["Unused."]);
		const ann = await join("ann", { [Failed.name]: false });
		await setModel(null);
		await ended(world, async () => {
			// It fails faster than anyone presses.
			await asServer(world, async (ctx) => {
				const bells = await ctx.get(Bells, {});
				for (const { person } of [world.owner, ann.who]) await bells.press({ session: world.session, person }, ctx);
			});
			await ask(world);
		});
		assert.deepEqual([bodies().length, bodies(ann.browser).length], [1, 1]);
		assert.match(bodies(ann.browser)[0] ?? "", /model/i);
		assert.deepEqual([await isOn(), await isOn(ann.device)], [false, false]);
	});

	it("starts no worker for one that is old, and tells nobody", async () => {
		await start(["Unused."]);
		await setModel(null);
		await switchPlugin(false);
		await ask(world);
		await becomes(world, "failed");
		const now = Date.now;
		const later = mock.method(Date, "now", () => now() + 2 * 60 * 60_000);
		try {
			world.server = await world.server.restart(context);
			const seen = new Set<number>();
			const watch = setInterval(() => {
				for (const pid of workers()) seen.add(pid);
			}, 50);
			await switchPlugin(true);
			await looked();
			clearInterval(watch);
			assert.equal(seen.size, 1, "the other session's alone");
			assert.equal(services.pushes.length, 0);
		} finally {
			later.mock.restore();
		}
	});
});

describe("the bell", () => {
	it("tells whoever pressed it once, whoever asked, over a restart", async () => {
		const open = gate("bell");
		await start([open.answer, "Done.", "Again."]);
		await ended(world, async () => {
			await send(world, timer);
			await becomes(world, "working");
			await press(true);
			await restart(world);
			assert.equal(await isOn(), true);
			open.open();
		});
		assert.deepEqual(bodies(), ["Done."]);
		assert.equal(await isOn(), false);
		await ended(world, () => send(world, timer));
		assert.equal(services.pushes.length, 1);
	});

	it("tells once who is told of every finish anyway", async () => {
		const open = gate("both");
		await start([open.answer, "Done."], EVERY_FINISH);
		await ended(world, async () => {
			await ask(world);
			await becomes(world, "working");
			await press(true);
			open.open();
		});
		assert.deepEqual(bodies(), ["Done."]);
	});

	it("rings at an end without words", async () => {
		const open = gate("silent");
		await start([open.answer, ""]);
		await ended(world, async () => {
			await send(world, timer);
			await becomes(world, "working");
			await press(true);
			open.open();
		});
		assert.deepEqual(bodies(), ["Finished"]);
	});

	it("goes silently when someone stops the agent", async () => {
		await start([HANGS]);
		await ended(world, async () => {
			await ask(world);
			await becomes(world, "working");
			await press(true);
			await stop();
		});
		assert.equal(await isOn(), false);
		assert.equal(services.pushes.length, 0);
	});

	it("isn't kept for later when nothing works any more", async () => {
		await start(["Done.", "Later."]);
		await ended(world, () => ask(world));
		await press(true);
		assert.equal(await isOn(), false);
		await ended(world, () => send(world, timer));
		assert.equal(services.pushes.length, 0);
	});

	it("tells nobody who took it back, and is only for who may see the session", async () => {
		const open = gate("back");
		await start([open.answer, "Done."]);
		await ended(world, async () => {
			await ask(world);
			await becomes(world, "working");
			await press(true);
			await press(false);
			open.open();
		});
		assert.equal(services.pushes.length, 0);
		const stranger = await turnOn(
			world,
			await makePerson(world.server, { name: "Eve" }, context),
			testBrowser("eve"),
		);
		await refused(press(true, stranger), "forbidden");
	});
});

/** Waits until the agent gave `text` as its last answer and works no more. */
const answered = (text: string) =>
	asServer(world, async (ctx) => {
		const control = await ctx.get(SessionControl, { session: world.session });
		for (;;) {
			const { state, answers } = await control.answer({ entries: 10 }, ctx);
			if (state === "idle" && answers.at(-1)?.text === text) break;
			await sleep(20, ctx);
		}
		await becomes(world, "none");
	});

/**
 * Waits until Pager looked at everything that stopped working so far, and told of it: another session's work, which
 * ends later, is dealt with too.
 */
async function looked(): Promise<void> {
	const other = { ...world, ...(await makeSession(world.server, world.owner, [HANGS], { name: "Other" })) };
	await ended(other, async () => {
		await send(other, timer);
		await becomes(other, "working");
		await stop(other);
	});
}

/** Gives the session's agent a model, or none: then it fails. */
const setModel = (model: string | null) =>
	asOwner(async (ctx) => {
		const access = await ctx.get(SessionAccess, { session: world.session, callerKey: callerKeyOf(world.owner) });
		const answer = await until(access.answer, (value) => value !== null, ctx);
		const agent = await ctx.get(AgentKind.contract, { workspace: world.session, thing: answer!.agentThing });
		const choice =
			model === null ? null : ({ provider: world.provider, model: ids.model(model), thinking: "off" } as const);
		const configure = withTicks(agent, "configure")!;
		await configure.setModel({ model: choice }, ctx);
		await configure.setModel({ conversation: ROOT_MAIN, model: choice }, ctx);
	});

/** The session workers of this Pi, each a process of its own. */
function workers(): number[] {
	try {
		return execFileSync("pgrep", ["-P", String(process.pid), "-f", "dist/worker.js"])
			.toString()
			.trim()
			.split("\n")
			.map(Number);
	} catch {
		// pgrep found none.
		return [];
	}
}

/** A raw P-256 public key as node:crypto takes it for ES256. */
function keyOf(key: string) {
	const raw = Buffer.from(key, "base64url");
	const [x, y] = [raw.subarray(1, 33), raw.subarray(33)].map((part) => part.toString("base64url"));
	return {
		key: createPublicKey({ key: { kty: "EC", crv: "P-256", x, y }, format: "jwk" }),
		dsaEncoding: "ieee-p1363",
	} as const;
}
