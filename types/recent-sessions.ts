// The Pi's sessions as every list shows them, the last active first: how the plugin learns what agents did.
import {
	type Attention,
	type Ctx,
	type EpochMs,
	type FacetHost,
	NO_TIME,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	SelectionList,
	type SelectionRow,
	type SessionId,
	type StoreSelf,
	sessionOf,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { serveSelections } from "@earendil-works/pi-roam/v1/server";
import { ROOT_MAIN, type SessionSummary, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { pagerPlugin } from "../plugin.ts";

export type RecentSession = {
	readonly session: SessionId;
	/** The main conversation. */
	readonly conversation: ConversationKey;
	/** When the newest final answer came; `NO_TIME` before the first. */
	readonly answeredAt: EpochMs;
	/** Whether any of its agents works, a subagent too. */
	readonly busy: boolean;
	/** When the newest message or final answer came; a run's steps don't move it. */
	readonly touchedAt: EpochMs;
	readonly attention: Attention;
};

const RecentSessions = pagerPlugin.selection("recent-sessions", {
	kinds: [SessionWorkspace],
	depth: "everything",
	sort: [{ by: "touchedAt", dir: "desc" }],
});

export function serveRecentSessions(host: FacetHost<PiRoamPrincipal>): void {
	serveSelections(host, [RecentSessions]);
}

/** Calls `fn` with the newest sessions now and after each change. */
export function followSessions(
	self: StoreSelf<PiRoamPrincipal>,
	fn: (sessions: readonly RecentSession[], ctx: Ctx<PiRoamPrincipal>) => Promise<void>,
): void {
	const { list } = self.get(SelectionList, {
		screen: pagerPlugin.id("recent-sessions"),
		selection: RecentSessions.name,
		workspace: PI_WORKSPACE,
	});
	self.on(list, ({ value }, ctx) => fn(value.rows.map(sessionIn), ctx));
}

function sessionIn(row: SelectionRow): RecentSession {
	// Cast: the Selection holds sessions only, whose summary this is.
	const summary = row.summary as SessionSummary | null;
	return {
		session: sessionOf(row.row as WorkspaceId),
		conversation: summary?.main ?? ROOT_MAIN,
		answeredAt: summary?.answeredAt ?? NO_TIME,
		busy: (summary?.busy ?? 0) > 0,
		touchedAt: row.touchedAt,
		attention: row.attention,
	};
}
