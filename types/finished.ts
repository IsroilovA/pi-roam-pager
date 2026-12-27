// An agent finished: a session has a new final answer and nothing in it works any more, so an agent that waits for its
// subagents is told once, with the end result, not at each report. It is not told while the session waits for an answer
// to a request: that person was told already that the agent needs them.
//
// Who asked since the last one decides the type, or a coordinator's threads would tell people of every step.
import {
	type Ctx,
	contribute,
	EpochMs,
	type FacetHost,
	lt,
	type PiRoamPrincipal,
	SessionId,
	sleep,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type ConversationKey, type InputAuthor, inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, type EntriesQuery, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { type NotificationType, Pager } from "../contract.server.ts";
import { newsFrom } from "../core/news.ts";
import { pagerPlugin } from "../plugin.ts";
import { plainText } from "./plain-text.ts";
import { followSessions, type RecentSession } from "./recent-sessions.ts";

export const Finished: NotificationType = {
	name: pagerPlugin.id("finished"),
	title: "Finished",
	on: true,
};

export const FinishedForPlugin: NotificationType = {
	name: pagerPlugin.id("finished-for-plugin"),
	title: "Answered an automation",
	description: "Includes schedules and coordinator reports.",
	on: true,
};

export const FinishedForAgent: NotificationType = {
	name: pagerPlugin.id("finished-for-agent"),
	title: "Answered another agent",
	on: false,
};

type Asker = "person" | "plugin" | "agent";
const TYPES: Readonly<Record<Asker, NotificationType>> = {
	person: Finished,
	plugin: FinishedForPlugin,
	agent: FinishedForAgent,
};

/** The newest answer dealt with of each session, while it is news. */
const DoneTable = pagerPlugin.table("finished", {
	version: 1,
	columns: { session: SessionId, at: EpochMs },
	key: ["session"],
	indexes: { by_at: ["at", "session"] },
});

/** A subagent's report starts the main agent a moment after the subagent stopped. */
const SETTLE_MS = 1_000;

export function serveFinished(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, pagerPlugin.id("finished-sessions"), (self) => {
		const done = self.table(DoneTable);
		const pager = self.get(Pager, {});

		const look = async (recent: RecentSession, ctx: Ctx) => {
			const { session, answeredAt: at, conversation } = recent;
			const last = (await self.tx((tx) => tx.get(done, { session }), ctx))?.at ?? newsFrom();
			if (at <= last) return;
			await sleep(SETTLE_MS, ctx);
			const control = await ctx.get(SessionControl, { session });
			const { state, answers } = await control.answer({ conversation, entries: ENTRIES }, ctx);
			// It goes on: its end changes the list again.
			if (state === "working") return;
			const asker = await askerSince(recent, last, ctx);
			if (asker !== "waiting") {
				const message = plainText(answers.find((answer) => answer.at === at)?.text ?? "");
				await pager.notify(
					{
						type: TYPES[asker].name,
						audience: { kind: "session", session },
						tag: session,
						at,
						...(message === "" ? {} : { message }),
					},
					ctx,
				);
			}
			await self.tx(async (tx) => {
				tx.put(done, { session, at });
			}, ctx);
		};

		followSessions(self, async (sessions, ctx) => {
			const from = newsFrom();
			await self.tx(async (tx) => {
				tx.deleteWhere(done, (row) => lt(row.at, from));
			}, ctx);
			const ended = sessions.filter(({ answeredAt, busy }) => answeredAt > from && !busy);
			await Promise.all(ended.map((recent) => look(recent, ctx)));
		});
	});
}

/** How far back the answer is looked for, in entries: messages sent since may already follow it. */
const ENTRIES = 10;
/** The most Pi reads back at once. */
const PAGE = 100;

/**
 * Who asked for the answers after the one at `last`: a person if one did, else a plugin, else an agent. Where only
 * subagents reported since, whoever asked before that. `waiting`: the newest thing asked is a request to a person.
 */
async function askerSince(
	{ session, conversation }: RecentSession,
	last: EpochMs,
	ctx: Ctx,
): Promise<Asker | "waiting"> {
	let asker: Asker | undefined;
	let isPast = false;
	let isNewest = true;
	for await (const entry of newestFirst(session, conversation, ctx)) {
		const message = entry.model?.[0];
		isPast ||= message?.role === "assistant" && message.timestamp <= last;
		if (isPast && asker !== undefined) break;
		if (isNewest && entry.kind === "pi.things.request") return "waiting";
		const sender = senderOf(entry);
		if (sender === undefined) continue;
		isNewest = false;
		if (sender === "person") return sender;
		if (sender === "plugin" || (sender === "agent" && asker === undefined)) asker = sender;
	}
	return asker ?? "person";
}

/** Who sent an entry, if it is an input. A person's answer to a request is one too. */
function senderOf(entry: EntryRecord): InputAuthor["kind"] | undefined {
	if (entry.kind !== "pi.things.reply" && entry.kind !== "pi.things.request-status") return inputAuthor(entry)?.kind;
	// Cast: only Pi writes these kinds. In the other states, expired for one, nobody answered.
	const { status } = entry.data as { readonly status: string };
	return status === "resolved" || status === "declined" ? "person" : "conversation";
}

async function* newestFirst(session: SessionId, conversation: ConversationKey, ctx: Ctx) {
	const held = withTicks(await ctx.get(AgentConversation, { session, conversation }), "read");
	if (held === undefined) return;
	for (let before: Partial<Pick<EntriesQuery, "maxEntry">> = {}; ; ) {
		const page = await held.entries({ limit: PAGE, ...before }, ctx);
		// Cast: Durable's entries, which the contract leaves untyped.
		const items = page.items as EntryRecord[];
		yield* items.toReversed();
		const [oldest] = items;
		if (!page.more || oldest === undefined) return;
		before = { maxEntry: (oldest.id - 1) as EntryRecord["id"] };
	}
}
