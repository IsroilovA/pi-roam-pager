// For other plugins' server code: add a type of notification, and notify people with it.
import {
	arr,
	EpochMs,
	event,
	lit,
	method,
	obj,
	opt,
	PersonId,
	SessionId,
	type Static,
	str,
	type TableItem,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { SAID, TypeName } from "./own.ts";
import { pagerPlugin } from "./plugin.ts";

/** A type of notification: every place has a switch for it. */
export type NotificationType = {
	/** `<your plugin>.<short>`, from your plugin's `id`: `pollsPlugin.id("closed")`. */
	readonly name: string;
	/**
	 * What happened, in a few words ("A poll closed"): its switch, and all people see where the text is hidden. Plain
	 * text as in your `plugin.json`, not a message: a Pi's server has no translations.
	 */
	readonly title: string;
	/** A line under the switch, only where people would choose wrongly without it. */
	readonly description?: string;
	/** Whether people are notified where nobody chose. */
	readonly on: boolean;
};

/** The types of notifications, by name; a plugin contributes its own as an array. */
export const NotificationTypes = pagerPlugin.registry<
	readonly NotificationType[],
	ReadonlyMap<string, TableItem<NotificationType>>
>("types", { version: 1 });

/** Everyone who may see a session, or people by name. The switches of the session, or of `place`, decide. */
export const Audience = union([
	obj({ kind: lit("session"), session: SessionId }),
	/** `place`: what it is about, left out for the whole Pi. Whether they may know of it is for you to check. */
	obj({ kind: lit("people"), people: arr(PersonId), place: opt(WorkspaceId) }),
]);
export type Audience = Static<typeof Audience>;

export const Notification = obj({
	type: TypeName,
	audience: Audience,
	...SAID,
	/**
	 * What it is about, a name of your own: a later one with the same tag takes the place of this one. Left out: nothing
	 * else.
	 */
	tag: opt(str({ min: 1, max: 100 })),
	/**
	 * When it happened, now if left out. Nobody is told the same `tag` twice for the same time or an older one, so with
	 * both a call may be repeated, after a restart too. Nobody is told what is over an hour old.
	 */
	at: opt(EpochMs),
});
export type Notification = Static<typeof Notification>;

export const Pager = pagerPlugin.local("pager", {
	version: 1,
	params: {},
	members: {
		/** Notifies the audience's devices. Sending goes on after it answers; a device that can't be reached is no error. */
		notify: method(Notification),
		/**
		 * It's over: nobody is told `tag` any more, and open pages take it away. With `people`, only for them. `type` is
		 * the one it was told with.
		 */
		clear: method(obj({ type: TypeName, tag: str(), people: opt(arr(PersonId)) })),
		cleared: event(obj({ person: PersonId, tag: str() })),
	},
});
