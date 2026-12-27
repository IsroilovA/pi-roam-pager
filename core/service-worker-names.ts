// What the page and its service worker call each other.
import { pagerPlugin } from "../plugin.ts";

/** The worker's folder. */
export const WORKER_SCOPE = `${pagerPlugin.route("push")}/`;

export const WORKER_PATH = `${WORKER_SCOPE}worker.js`;

/** The worker asks an open page to go to `url`; the page answers on the port that it does. */
export const OPEN_MESSAGE = pagerPlugin.id("open");
