// What a device is to the page: how it stands, and what it can be asked. `this-device.ts` says who it is.
import { invalid } from "@earendil-works/pi-roam/v1";
import { messages } from "../messages.ts";
import type { PushAddress } from "../own.ts";

/** Why it can't have notifications: a message's key. */
export type Obstacle = "inApp" | "inFrame" | "insecure" | "notOnHomeScreen" | "oldSystem" | "unsupported" | "denied";

/** The notifications that are over: one, or all about these places. */
export type Over = { readonly tag: string } | { readonly places: readonly string[] };

export type ThisDevice = {
	readonly standing: "allowed" | "notAsked" | Obstacle;
	/**
	 * Its address for pushes signed with the Pi's `key`: the one it has, or a new one. Asks the person if nobody did, so
	 * it has to come first in a press.
	 */
	turnOn(key: string): Promise<PushAddress>;
	turnOff(): Promise<void>;
	takeAway(over: Over): Promise<void>;
};

/** Tells `found` how the device stands, now and later, until the function it answers is called. */
export type Follow = (found: (device: ThisDevice) => void) => () => void;

/** The error that says `why` to whoever pressed. */
export const refused = (why: "denied" | "dismissed" | "subscribeFailed", cause: unknown = why) =>
	invalid("args", `pager: not turned on: ${String(cause)}`, { message: messages.message(why) });
