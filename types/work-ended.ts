// An agent is done: nothing in its session works any more and no request of its work is open. Told once, by how the main
// conversation's run ended, and here alone the bells people pressed in the session ring or go.
//
// The end of a session's work is known by the time of the main conversation's newest entry, which every end moves, also
// one without words. The last one dealt with is kept, so none is told twice, over a restart either, and the next work
// begins after it.
import {
	type Ctx,
	callerKeyOf,
	contribute,
	EpochMs,
	type FacetHost,
	NO_TIME,
	obj,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	SelectionList,
	type SelectionRow,
	SessionId,
	sessionOf,
	sleep,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { SessionAccess, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { AgentKind, type SessionSummary, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { type NotificationType, Pager } from "../contract.server.ts";
import { newsFrom } from "../core/news.ts";
import { pagerPlugin } from "../plugin.ts";
import { Bells } from "./bells.ts";
import { lastPerson, workBetween } from "./conversation.ts";
import { plainText } from "./plain-text.ts";

export const Finished: NotificationType = {
	name: pagerPlugin.id("finished"),
	title: "Finished",
	description: "Each time you ask. For one task, use the bell beside Send.",
	on: false,
};

export const Failed: NotificationType = {
	name: pagerPlugin.id("failed"),
	title: "Failed",
	on: true,
};

/** The Pi's sessions as every list shows them, the last active first. */
const RecentSessions = pagerPlugin.selection("recent-sessions", {
	kinds: [SessionWorkspace],
	depth: "everything",
	sort: [{ by: "touchedAt", dir: "desc" }],
});

/** When the last work dealt with ended, by session. */
const EndedTable = pagerPlugin.table("ended", {
	version: 1,
	columns: { session: SessionId, at: EpochMs },
	key: ["session"],
});

/** Looks at one session that stopped working, apart from the others: its worker may be slow to start, or broken. */
const LookJob = pagerPlugin.job("look", { version: 1, args: obj({ session: SessionId }), result: obj({}) });

/** A subagent's report starts the main agent a moment after the subagent stopped. */
const SETTLE_MS = 1_000;

export function serveWorkEnded(host: FacetHost<PiRoamPrincipal>): void {
	serveSelections(host, [RecentSessions]);
	contribute(host, pagerPlugin.id("work-ended"), (self) => {
		const ended = self.table(EndedTable);
		const pager = self.get(Pager, {});
		const bells = self.get(Bells, {});

		const look = self.job(LookJob, {
			run: async ({ session }, ctx) => {
				await sleep(SETTLE_MS, ctx);
				const end = await endOf(session, ctx);
				const from = (await self.tx((tx) => tx.get(ended, { session }), ctx))?.at ?? NO_TIME;
				if (end === undefined || end.at <= from) return {};
				const { conversation, run, at } = end;
				const pressed = bells.bySession.value[session] ?? [];
				if (run.kind !== "stopped") {
					if (at <= newsFrom()) return {};
					const work = await workBetween({ session, conversation }, from, at, ctx);
					if (work === undefined) return {};
					const isFailed = run.kind === "failed";
					const message = isFailed ? run.detail?.trim().slice(0, 1000) : plainText(work.words);
					const said = {
						type: isFailed ? Failed.name : Finished.name,
						about: { kind: "session", session },
						tag: session,
						at,
						...(message ? { message } : {}),
					} as const;
					const last = isFailed ? await lastPerson({ session, conversation }, ctx) : undefined;
					const people = isFailed ? (last === undefined ? [] : [last]) : [...work.people];
					// The same tag and time: whoever is among both is told once.
					await pager.notify({ ...said, people: pressed, always: true }, ctx);
					await pager.notify({ ...said, people }, ctx);
				}
				await bells.drop({ session, people: pressed }, ctx);
				await self.tx(async (tx) => {
					tx.put(ended, { session, at });
				}, ctx);
				return {};
			},
		});

		const { list } = self.get(SelectionList, {
			screen: pagerPlugin.id("recent-sessions"),
			selection: RecentSessions.name,
			workspace: PI_WORKSPACE,
		});
		let seen: ReadonlyMap<SessionId, string> = new Map();
		self.on(list, async ({ value }, ctx) => {
			const now = new Map(value.rows.map((row) => [sessionIn(row), stateOf(row)]));
			for (const row of value.rows) {
				const session = sessionIn(row);
				if (row.attention !== "working" && now.get(session) !== seen.get(session))
					await look.start({ session }, ctx);
			}
			seen = now;
		});

		self.contribute(SessionRemoved, async (session, ctx) => {
			await self.tx(async (tx) => {
				tx.delete(ended, { session });
			}, ctx);
		});
	});
}

/** The main conversation's run and newest entry, once nothing in the session works. */
async function endOf(session: SessionId, ctx: Ctx) {
	const access = await ctx.get(SessionAccess, { session, callerKey: callerKeyOf({ kind: "server" }) });
	const answer = await until(access.answer, () => true, ctx);
	if (answer === null) return undefined;
	const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: answer.agentThing });
	const main = await until(agent.main, () => true, ctx);
	const { rows } = await until(agent.conversations, () => true, ctx);
	const row = rows.find(({ conversation }) => conversation === main);
	if (row === undefined || rows.some(({ run }) => run.kind === "busy")) return undefined;
	return { conversation: row.conversation, run: row.run, at: row.lastActivityAt };
}

// Cast: the Selection holds sessions only.
const sessionIn = (row: SelectionRow) => sessionOf(row.row as WorkspaceId);

const stateOf = ({ touchedAt, summary }: SelectionRow) => {
	// Cast: the same.
	const { run, busy, answeredAt } = (summary as SessionSummary | null) ?? {};
	return [touchedAt, run, busy, answeredAt].join();
};
