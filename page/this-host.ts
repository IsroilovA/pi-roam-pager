// This device where the page is in a frame, and the page around it notifies in its place: the page's side of `spec/`.
import { CHANNEL, type HostMessage, type Over, type PageMessage, readHostMessage } from "../spec/schemas.ts";
import { type Follow, refused } from "./device.ts";
import { followBrowser } from "./this-browser.ts";

type Answer = Exclude<HostMessage, { kind: "hello" }>;

export const followHost: Follow = (found) => {
	const { parent } = window;
	/** The first host's: nobody else is listened to or told anything after it. */
	let origin: string | undefined;
	let asks = 0;
	const waiting = new Map<number, (answer: Answer) => void>();

	const say = (message: PageMessage) => parent.postMessage({ channel: CHANNEL, message }, origin ?? "*");
	const greet = () => say({ version: 1, kind: "hello" });
	/** Says it at once: a press counts for the host only for a moment. */
	const ask = (message: (ask: number) => PageMessage) =>
		new Promise<Answer>((resolve) => {
			waiting.set(++asks, resolve);
			say(message(asks));
		});

	const turnOn = async (key: string) => {
		const answer = await ask((ask) => ({ version: 1, kind: "turnOn", ask, key }));
		greet();
		if (answer.kind === "turnedOn") return answer.address;
		const why = answer.kind === "refused" ? answer.why : "failed";
		throw refused(why === "failed" ? "subscribeFailed" : why);
	};
	const turnOff = async () => void (await ask((ask) => ({ version: 1, kind: "turnOff", ask })));
	const takeAway = async (over: Over) => say({ version: 1, kind: "takeAway", over });

	const heard = (event: MessageEvent<unknown>) => {
		if (event.source !== parent || (origin !== undefined && event.origin !== origin)) return;
		const message = readHostMessage(event.data, event.origin);
		if (message === undefined) return;
		if (message.kind === "hello") {
			origin = event.origin;
			const { name, opens, standing } = message;
			found({ standing, host: { name, opens }, turnOn, turnOff, takeAway });
		} else {
			waiting.get(message.ask)?.(message);
			waiting.delete(message.ask);
		}
	};
	window.addEventListener("message", heard);
	window.addEventListener("focus", greet);
	// Until somebody answers it is the browser itself, which says that it can't.
	followBrowser(found)();
	greet();
	return () => {
		window.removeEventListener("message", heard);
		window.removeEventListener("focus", greet);
	};
};
