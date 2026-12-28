// What every open page does for notifications, drawing nothing: it says that it is visible, keeps this device's address
// fresh, takes away what is over, and goes where a tap leads.
//
// Adapted from Alerts by Jan Bureš, MIT: see THIRD_PARTY_NOTICES.md.
import { BACKGROUND_CONTEXT, reportError } from "@earendil-works/pi-roam/v1";
import { type Held, navigate, useEvents, useHeld } from "@earendil-works/pi-roam/v1/web";
import { pageSignIn } from "@earendil-works/pi-roam/v1/web/sign-in";
import { useEffect, useState, useSyncExternalStore } from "react";
import { OPEN_MESSAGE } from "../core/service-worker-names.ts";
import { MyDevices, VisiblePage } from "../own.ts";
import type { ThisDevice } from "./device.ts";
import { useThisDevice } from "./this-device.ts";

const NOTHING = [] as const;
const READ = ["key", "devices", "watched"] as const;

export function PageHold() {
	const isVisible = useSyncExternalStore(onVisibility, () => document.visibilityState === "visible");
	useHeld(VisiblePage, isVisible ? {} : undefined, NOTHING);
	const hold = useHeld(MyDevices, {}, READ);
	const mine = hold.kind === "ready" ? hold.held : undefined;
	const device = useThisDevice();
	useRenewal(device, mine?.data, mine?.plain.register);

	const watched = mine?.data.watched;
	useEffect(() => {
		if (watched !== undefined && watched.length > 0) quietly(device?.takeAway({ places: watched }));
	}, [device, watched]);
	useEvents(mine?.plain.cleared, ({ value: { tag } }) => quietly(device?.takeAway({ tag })));
	useEffect(goWhereTapped, []);
	return null;
}

type Mine = Held<typeof MyDevices, typeof READ>;

/** A browser may change or lose its address by itself, so a page of a device that is on tells it again at its start. */
function useRenewal(
	device: ThisDevice | undefined,
	data: Mine["data"] | undefined,
	register: Mine["plain"]["register"] | undefined,
): void {
	const [own] = useState(pageSignIn);
	const key = data?.devices.some(({ signIn }) => signIn === own) ? data.key : "";
	useEffect(() => {
		if (key === "" || register === undefined || device?.standing !== "allowed") return;
		quietly(device.turnOn(key).then((address) => register(address, BACKGROUND_CONTEXT)));
	}, [device, key, register]);
}

/** Nobody waits for these: what fails now, offline for example, is done at the next page start. */
function quietly(work: Promise<unknown> | undefined): void {
	work?.catch((error: unknown) => {
		if (navigator.onLine) reportError("pager: the page's part failed", error);
	});
}

function onVisibility(changed: () => void): () => void {
	document.addEventListener("visibilitychange", changed);
	return () => document.removeEventListener("visibilitychange", changed);
}

/** The service worker asks an open page before it opens a new one. */
function goWhereTapped() {
	if (!("serviceWorker" in navigator)) return;
	const opened = ({ data, ports }: MessageEvent) => {
		if (data?.type !== OPEN_MESSAGE) return;
		const { origin, pathname, search } = new URL(data.url);
		if (origin !== window.location.origin) return;
		ports[0]?.postMessage(true);
		navigate(pathname + search);
	};
	navigator.serviceWorker.addEventListener("message", opened);
	navigator.serviceWorker.startMessages();
	return () => navigator.serviceWorker.removeEventListener("message", opened);
}
