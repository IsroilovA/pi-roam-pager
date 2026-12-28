// The bells people pressed: each wants to know once when a session's agent is done with what it is at, whatever their
// switches say. The end of that work settles them (`work-ended.ts`).
import {
	type Admission,
	allow,
	arr,
	callerKeyOf,
	constant,
	contribute,
	deny,
	eq,
	type FacetHost,
	inArray,
	map,
	method,
	obj,
	PersonId,
	type PiRoamPrincipal,
	query,
	SessionId,
	until,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { PersonsRemoved, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import type { SessionSummary } from "@earendil-works/pi-roam/v1/sessions";
import { Bell } from "../own.ts";
import { pagerPlugin } from "../plugin.ts";

const BellsTable = pagerPlugin.table("bells", {
	version: 1,
	columns: { session: SessionId, person: PersonId },
	key: ["session", "person"],
});

/** Server only; it checks no caller. */
export const Bells = pagerPlugin.local("bells", {
	version: 1,
	params: {},
	members: {
		/** Who pressed the bell, by session. */
		bySession: map(arr(PersonId)),
		press: method(obj({ session: SessionId, person: PersonId })),
		/** Takes people's bells back. */
		drop: method(obj({ session: SessionId, people: arr(PersonId) })),
		forgetSession: method(obj({ session: SessionId })),
		forgetPeople: method(obj({ people: arr(PersonId) })),
	},
});

/** More bells than are ever waiting at once. */
const BELLS_MAX = 10_000;

export function serveBells(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Bells, (_params, self) => {
		const bells = self.table(BellsTable);
		const all = self.query(bells, query(BellsTable), BELLS_MAX);
		return {
			bySession: self.derive([all], ([rows]) => {
				const bySession: Record<SessionId, PersonId[]> = {};
				for (const { session, person } of rows) bySession[session] = [...(bySession[session] ?? []), person];
				return bySession;
			}),
			press: (bell, ctx) =>
				self.tx(async (tx) => {
					tx.put(bells, bell);
					return null;
				}, ctx),
			drop: ({ session, people }, ctx) =>
				self.tx(async (tx) => {
					for (const person of people) tx.delete(bells, { session, person });
					return null;
				}, ctx),
			forgetSession: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(bells, (row) => eq(row.session, session));
					return null;
				}, ctx),
			forgetPeople: ({ people }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(bells, (row) => inArray(row.person, people));
					return null;
				}, ctx),
		};
	});
	host.serve(
		Bell,
		({ session }, _principal, { person }, self) => {
			const bells = self.get(Bells, {});
			return {
				on: self.derive([bells.bySession], ([bySession]) => bySession[session]?.includes(person) === true),
				press: async ({ on }, ctx) => {
					if (!on) return bells.drop({ session, people: [person] }, ctx);
					const { activity } = await ctx.get(Workspace, { workspace: session });
					const now = activity === undefined ? undefined : await until(activity, () => true, ctx);
					// Cast: a session's summary is this one, none before its first work.
					const summary = (now?.summary ?? null) as SessionSummary | null;
					// It was done before the press arrived: there is nothing to wait for.
					if (summary === null || summary.busy === 0) return null;
					return bells.press({ session, person }, ctx);
				},
			};
		},
		{
			admit: ({ session }, principal, self) => {
				if (principal.kind !== "person") return constant(deny("pager: only people press a bell"));
				const { person } = principal;
				const { answer } = self.get(SessionAccess, { session, callerKey: callerKeyOf(principal) });
				return self.derive(
					[answer],
					([given]): Admission<{ person: PersonId }> =>
						given?.ticks.includes("read") === true ? allow({ person }) : deny("pager: no access to this session"),
				);
			},
		},
	);
	contribute(host, pagerPlugin.id("forget-bells"), (own) => {
		const bells = own.get(Bells, {});
		own.contribute(SessionRemoved, async (session, ctx) => void (await bells.forgetSession({ session }, ctx)));
		own.contribute(PersonsRemoved, async (persons, ctx) => {
			await bells.forgetPeople({ people: [...persons] }, ctx);
		});
	});
}
