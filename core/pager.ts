// Notifies people: those who want it and may know, once each, and again while a push service fails.
import {
	and,
	bool,
	type Ctx,
	EpochMs,
	epochNow,
	eq,
	type FacetHost,
	invalid,
	isChordError,
	lt,
	obj,
	opt,
	PersonId,
	type PiRoamPrincipal,
	type PluginName,
	query,
	reportError,
	SignInId,
	sleep,
	str,
	uuidv7,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { About, type Notification, type NotificationType, NotificationTypes, Pager } from "../contract.server.ts";
import { pagerPlugin } from "../plugin.ts";
import { mayKnow } from "./access.ts";
import { Cleared } from "./cleared.ts";
import { Devices } from "./devices.ts";
import { newsFrom } from "./news.ts";
import { preferenceOf } from "./preference-of.ts";
import { Sender, Told } from "./sender.ts";
import { isOn, TypeSwitches } from "./type-switches.ts";
import { Watching } from "./watching.ts";

/** The newest told of each tag to each person, while it is news. `over`: they know, or it is settled. */
const NotifiedTable = pagerPlugin.table("notified", {
	version: 1,
	columns: { person: PersonId, tag: str(), place: str(), at: EpochMs, over: bool() },
	key: ["person", "tag"],
	indexes: { by_at: ["at", "person", "tag"], by_place: ["person", "place", "tag"], by_tag: ["tag", "person"] },
});

/**
 * One notification for one device. It is kept in the store, in the commit that marks it told, until the push service
 * took it: a restart neither loses it nor sends it again.
 */
const PushJob = pagerPlugin.job("push", {
	version: 1,
	args: obj({ person: PersonId, signIn: SignInId, at: EpochMs, about: opt(About), told: Told }),
	result: obj({}),
	persist: { resume: "rerun" },
});

/** How long to wait before each new try. Together they last about as long as something is news. */
const RETRY_MS = [10_000, 60_000, 5 * 60_000, 15 * 60_000, 30 * 60_000];

export function servePager(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Pager, (_params, self) => {
		const notified = self.table(NotifiedTable);
		const types = self.registry(NotificationTypes);
		const runtime = self.registry(ServerRuntime);
		const devices = self.get(Devices, {});
		const sender = self.get(Sender, {});
		const watching = self.get(Watching, {});
		const cleared = self.get(Cleared, {});

		const typeOf = (name: string): NotificationType => {
			const known = types.value.get(name);
			if (known === undefined) throw invalid("args", `pager: there is no type of notification ${name}`);
			return known.value;
		};

		const isNews = (person: PersonId, tag: string, at: EpochMs, ctx: Ctx) =>
			self.tx(async (tx) => {
				const row = await tx.get(notified, { person, tag });
				return row !== undefined && row.at === at && !row.over && at > newsFrom();
			}, ctx);

		const push = self.job(PushJob, {
			run: async ({ person, signIn, at, about, told }, ctx) => {
				const { tag, place } = told;
				for (let tries = 0; await isNews(person, tag, at, ctx); tries++) {
					if (place !== undefined && watching.byPerson.value[person]?.includes(place)) break;
					if (about !== undefined && !(await mayKnow(person, about, ctx))) break;
					const handed = await sender.send({ signIn, told }, ctx);
					if (handed.kind === "refused")
						reportError("pager: a push service refused a notification", new Error(handed.why), ctx);
					const wait = RETRY_MS[tries];
					if (handed.kind !== "later" || wait === undefined) break;
					await sleep(Math.max(wait, handed.afterMs), ctx);
				}
				return {};
			},
		});

		// Whoever looks at a session knows what is new there.
		self.on(watching.byPerson, ({ value }, ctx) =>
			self.tx(async (tx) => {
				for (const [person, places] of Object.entries(value))
					for (const place of places)
						tx.updateWhere(
							notified,
							// Cast: the map's keys are the people's ids.
							(row) => and(eq(row.person, person as PersonId), eq(row.place, place)),
							{ over: true },
						);
			}, ctx),
		);

		/** Those of `people` who have a device, want such a notification and may know what it is about. */
		const reached = async ({ people, about, always }: Notification, type: NotificationType, ctx: Ctx) => {
			const isReached = async (person: PersonId) =>
				devices.byPerson.value[person] !== undefined &&
				(always === true || isOn(type, await preferenceOf(runtime.value, person, TypeSwitches, ctx))) &&
				(about === undefined || (await mayKnow(person, about, ctx)));
			const all = [...new Set(people)];
			const answers = await Promise.all(all.map(isReached));
			return all.filter((_, index) => answers[index]);
		};

		return {
			notify: async (notification, ctx) => {
				const { type: name, about, title, message, open, tag: own = uuidv7(), at = epochNow() } = notification;
				const type = typeOf(name);
				if (at <= newsFrom()) return null;
				const plugin = pluginOf(name);
				const place = about?.kind === "session" ? about.session : about?.place;
				try {
					const people = await reached(notification, type, ctx);
					if (people.length === 0) return null;
					const source =
						place === undefined
							? (runtime.value.plugins.rows().byName(plugin)?.manifest?.title ?? plugin)
							: (await ctx.get(Workspace, { workspace: place })).info.value.name;
					const tag = `${plugin}:${own}`;
					const told: Told = {
						source,
						about: type.title,
						open: open ?? (place === undefined ? "/" : `/at/w/${place}`),
						tag,
						...(title === undefined ? {} : { title }),
						...(message === undefined ? {} : { message }),
						...(place === undefined ? {} : { place }),
					};
					await self.tx(async (tx) => {
						for (const person of people) {
							if (((await tx.get(notified, { person, tag }))?.at ?? 0) >= at) continue;
							tx.put(notified, { person, tag, place: place ?? "", at, over: false });
							for (const { signIn } of devices.byPerson.value[person] ?? [])
								tx.start(push, { person, signIn, at, told, ...(about === undefined ? {} : { about }) });
						}
					}, ctx);
					await self.tx(async (tx) => {
						tx.deleteWhere(notified, (row) => lt(row.at, newsFrom()));
					}, ctx);
				} catch (error) {
					// The place was archived or removed meanwhile: nobody may see it.
					if (!isChordError(error, "forbidden")) throw error;
				}
				return null;
			},
			clear: async ({ type, tag: own, people }, ctx) => {
				const tag = `${pluginOf(typeOf(type).name)}:${own}`;
				const over: PersonId[] = [];
				for await (const { person } of notified.rows(
					query(NotifiedTable).where((row) => eq(row.tag, tag)),
					ctx,
				))
					if (people?.includes(person) ?? true) over.push(person);
				await self.tx(async (tx) => {
					for (const person of over) tx.update(notified, { person, tag }, { over: true });
				}, ctx);
				for (const person of over) await cleared.tell({ person, tag }, ctx);
				return null;
			},
		};
	});
}

/** The plugin a type's name says it is of. Before a tag, so two plugins' tags never take each other's place. */
const pluginOf = (type: string) => type.slice(0, type.lastIndexOf(".")) as PluginName;
