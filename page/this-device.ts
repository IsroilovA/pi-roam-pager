// This device, as the settings and every open page have it. They don't know who notifies on it.
import { useSyncExternalStore } from "react";
import type { ThisDevice } from "./device.ts";
import { followBrowser } from "./this-browser.ts";

let device: ThisDevice | undefined;
let stop = () => {};
const watching = new Set<() => void>();

/** `undefined`: nobody looked yet. */
export const useThisDevice = (): ThisDevice | undefined => useSyncExternalStore(watch, () => device);

function watch(changed: () => void): () => void {
	watching.add(changed);
	if (watching.size === 1) stop = followBrowser(found);
	return () => {
		watching.delete(changed);
		if (watching.size === 0) stop();
	};
}

function found(now: ThisDevice): void {
	// The same as before is no news: a new one would have the page renew its address at each look.
	if (device?.standing === now.standing) return;
	device = now;
	for (const changed of watching) changed();
}
