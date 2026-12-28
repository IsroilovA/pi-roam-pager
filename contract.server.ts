// For other plugins' server code: add a type of notification, and notify people with it.
import {
	arr,
	EpochMs,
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

/** A type of notification: every person has a switch for it. */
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
	/** Whether people who never chose are notified. */
	readonly on: boolean;
};

/** The types of notifications, by name; a plugin contributes its own as an array. */
export const NotificationTypes = pagerPlugin.registry<
	readonly NotificationType[],
	ReadonlyMap<string, TableItem<NotificationType>>
>("types", { version: 1 });

/** What a notification is about. Only those who may see it are told, asked again right before each push. */
export const About = union([
	/** What a session's agents say: for those who may read it. */
	obj({ kind: lit("session"), session: SessionId }),
	/** Something at a place: for those with a role there. */
	obj({ kind: lit("place"), place: WorkspaceId }),
]);
export type About = Static<typeof About>;

export const Notification = obj({
	type: TypeName,
	people: arr(PersonId),
	/** Left out: your plugin. */
	about: opt(About),
	/** Tells also those of `people` who switched the type off: they asked for this one. */
	always: opt(lit(true)),
	...SAID,
	/**
	 * A name of your own, shared by all your types: a later one with the same tag takes the place of this one. Left out:
	 * it stands alone.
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
	version: 2,
	params: {},
	members: {
		/** Notifies the people's devices. Sending goes on after it answers; a device that can't be reached is no error. */
		notify: method(Notification),
		/**
		 * It's over: nobody is told `tag` any more, and open pages take it away. With `people`, only for them. `type`:
		 * any of your types.
		 */
		clear: method(obj({ type: TypeName, tag: str(), people: opt(arr(PersonId)) })),
	},
});
