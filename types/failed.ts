// An agent failed: a session's attention turned to `failed`.
import {
	type Ctx,
	callerKeyOf,
	contribute,
	type EpochMs,
	type FacetHost,
	type PiRoamPrincipal,
	until,
} from "@earendil-works/pi-roam/v1";
import { SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { type NotificationType, Pager } from "../contract.server.ts";
import { pagerPlugin } from "../plugin.ts";
import { followSessions, type RecentSession } from "./recent-sessions.ts";

export const Failed: NotificationType = {
	name: pagerPlugin.id("failed"),
	title: "Failed",
	on: true,
};

export function serveFailed(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, pagerPlugin.id("failed-sessions"), (self) => {
		const pager = self.get(Pager, {});
		/** The failures looked at. After a restart they are looked at again, and `Pager` knows the ones it told. */
		let known: ReadonlySet<string> = new Set();
		followSessions(self, async (sessions, ctx) => {
			// With the time: a next failure may follow so fast that the session never seemed to work in between.
			const failures = new Map(
				sessions
					.filter(({ attention }) => attention === "failed")
					.map((recent) => [`${recent.session} ${recent.touchedAt}`, recent]),
			);
			for (const [key, recent] of failures) {
				if (known.has(key)) continue;
				const failure = await failureOf(recent, ctx);
				if (failure === undefined) {
					// It works again. The list says so next, and may skip that if it soon fails anew.
					failures.delete(key);
					continue;
				}
				const { session } = recent;
				const audience = { kind: "session", session } as const;
				await pager.notify({ type: Failed.name, audience, tag: session, ...failure }, ctx);
			}
			known = new Set(failures.keys());
		});
	});
}

/** When and why the session's agent failed; `undefined` when it is no longer failed. */
async function failureOf(
	{ session, conversation }: RecentSession,
	ctx: Ctx,
): Promise<{ readonly at: EpochMs; readonly message?: string } | undefined> {
	const access = await ctx.get(SessionAccess, { session, callerKey: callerKeyOf({ kind: "server" }) });
	const answer = await until(access.answer, (value) => value !== undefined, ctx);
	if (answer === null) return undefined;
	const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: answer.agentThing });
	const { rows } = await until(agent.conversations, (value) => value !== undefined, ctx);
	const main = rows.find((row) => row.conversation === conversation);
	if (main?.run.kind !== "failed") return undefined;
	const why = main.run.detail?.trim().slice(0, 1000);
	return { at: main.lastActivityAt, ...(why ? { message: why } : {}) };
}
