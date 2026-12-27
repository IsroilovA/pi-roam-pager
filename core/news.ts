// How old something may be and still be news: what happened long ago, while the plugin was off, stays untold.
import { type EpochMs, epochNow, epochPlus } from "@earendil-works/pi-roam/v1";

const NEWS_MS = 60 * 60_000;

/** Only what happened after this is told. */
export const newsFrom = (): EpochMs => epochPlus(epochNow(), -NEWS_MS);
