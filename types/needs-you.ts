// An agent needs someone: a request waits in a person's Inbox. Every request does, also one with no card in a chat.
import {
	type Context,
	contribute,
	type FacetHost,
	type PersonId,
	type PiRoamPrincipal,
	RequestInbox,
	type RequestView,
	until,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { type Notification, type NotificationType, Pager } from "../contract.server.ts";
import { Devices } from "../core/devices.ts";
import { pagerPlugin } from "../plugin.ts";

export const NeedsYou: NotificationType = {
	name: pagerPlugin.id("needs-you"),
	title: "Needs you",
	on: true,
};

/** The most an Inbox gives at once, newest first. */
const NEWEST = 100;

export function serveNeedsYou(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, pagerPlugin.id("inboxes"), (self) => {
		// The one type that reads the core: only whoever has a device is worth following, not everyone on this Pi.
		const devices = self.get(Devices, {});
		const pager = self.get(Pager, {});
		const runtime = self.registry(ServerRuntime);

		/** Follows the person's Inbox until `ctx` ends, as that person: Pi gives an Inbox to nobody else. */
		const follow = (person: PersonId, ctx: Context) =>
			runtime.value.host.root(
				async (as) => {
					const inbox = await as.get(RequestInbox, {});
					let waiting: ReadonlySet<string> = new Set();
					for (let seen: string | undefined; ; ) {
						seen = await until(inbox.revision, (revision) => revision !== seen, as);
						const { rows } = await inbox.actionablePage({ limit: NEWEST }, as);
						for (const request of rows) await pager.notify(notificationOf(request, person), as);
						const now = new Set<string>(rows.map(({ request }) => request));
						for (const tag of waiting)
							if (!now.has(tag)) await pager.clear({ type: NeedsYou.name, tag, people: [person] }, as);
						waiting = now;
					}
				},
				ctx,
				// The name is only recorded on writes, and this only reads.
				{ principal: { kind: "person", person, name: "" } },
			);

		self.onLive(async (ctx) => {
			for (;;) {
				const { value } = devices.byPerson;
				const { context, cancel } = withCancel(ctx);
				try {
					// An Inbox that can't be followed throws here, and Pi starts this again after a while.
					await Promise.race([
						until(devices.byPerson, (now) => !samePeople(now, value), context),
						// Cast: the map's keys are the people's ids.
						...Object.keys(value).map((person) => follow(person as PersonId, context)),
					]);
				} finally {
					cancel();
				}
			}
		});
	});
}

const samePeople = (a: object, b: object) => Object.keys(a).sort().join() === Object.keys(b).sort().join();

export function notificationOf(view: RequestView, person: PersonId): Notification {
	const { request, workspace, description, why, waiting, raisedAt } = view;
	const message = (why || waiting)?.slice(0, 1000);
	return {
		type: NeedsYou.name,
		audience: { kind: "people", people: [person], place: workspace },
		title: description.slice(0, 200),
		...(message ? { message } : {}),
		open: `/at/w/${workspace}/-/~inbox/${encodeURIComponent(request)}?app=pi.coding.app`,
		tag: request,
		at: raisedAt,
	};
}
