// This device, as the settings and every open page have it. They don't know who notifies on it.

import { pageSignIn } from "@earendil-works/pi-roam/v1/web/sign-in";
import { useState, useSyncExternalStore } from "react";
import type { MyDevice } from "../own.ts";
import type { ThisDevice } from "./device.ts";
import { followBrowser } from "./this-browser.ts";
import { followHost } from "./this-host.ts";

let device: ThisDevice | undefined;
let stop = () => {};
const watching = new Set<() => void>();

/** `undefined`: nobody looked yet. */
export const useThisDevice = (): ThisDevice | undefined => useSyncExternalStore(watch, () => device);

function watch(changed: () => void): () => void {
	watching.add(changed);
	if (watching.size === 1) stop = (window.parent === window ? followBrowser : followHost)(found);
	return () => {
		watching.delete(changed);
		if (watching.size === 0) stop();
	};
}

function found(now: ThisDevice): void {
	// The same as before is no news: a new one would have the page renew its address at each look.
	if (
		device?.standing === now.standing &&
		device.host?.name === now.host?.name &&
		device.host?.opens === now.host?.opens
	)
		return;
	device = now;
	for (const changed of watching) changed();
}

/** Its row among the person's `devices`, if it is on. A sign-in has one, and it is this only where it was turned on here. */
export function useOwnRow(devices: readonly MyDevice[] | undefined): MyDevice | undefined {
	const [here] = useState(pageSignIn);
	const opens = useThisDevice()?.host?.opens ?? "";
	return devices?.find((row) => row.signIn === here && row.opens === opens);
}
