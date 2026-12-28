// The messages between a Pi's page and the page around it (`README.md`), one source for both sides: the page reads its
// host's with `readHostMessage`, and a host follows `readPageMessage`.
import { arr, checkValue, int, lit, obj, opt, type Schema, type Static, str, union } from "@earendil-works/pi-roam/v1";

export const CHANNEL = "pi-notifications";
const version = lit(1);

const Ask = int({ min: 1, max: Number.MAX_SAFE_INTEGER });

const HOST = {
	/** What the person calls this Pi there. */
	name: str({ min: 1, max: 100 }),
	/** The start of the address a tap opens: that of a page of the Pi goes behind it. */
	opens: str({ max: 200, pattern: "^https?://[!-~]+$" }),
};

/** Who notifies in this browser's place. */
export const Host = obj(HOST);
export type Host = Static<typeof Host>;

export const opensAt = ({ opens }: Host, address: string): string => opens + encodeURIComponent(address);

/** What a browser says of its push subscription. */
const Address = obj({ endpoint: str({ max: 2048 }), p256dh: str({ max: 100 }), auth: str({ max: 50 }) });

export const HostMessage = union([
	obj({
		version,
		kind: lit("hello"),
		...HOST,
		standing: union([
			lit("allowed"),
			lit("notAsked"),
			lit("denied"),
			lit("notOnHomeScreen"),
			lit("oldSystem"),
			lit("unsupported"),
		]),
	}),
	obj({ version, kind: lit("turnedOn"), ask: Ask, address: Address }),
	obj({ version, kind: lit("refused"), ask: Ask, why: union([lit("denied"), lit("dismissed"), lit("failed")]) }),
	obj({ version, kind: lit("turnedOff"), ask: Ask }),
]);
export type HostMessage = Static<typeof HostMessage>;

/** The notifications that are over: one, or all about these places. */
export const Over = union([obj({ tag: str({ max: 300 }) }), obj({ places: arr(str({ max: 100 }), { max: 1000 }) })]);
export type Over = Static<typeof Over>;

export const PageMessage = union([
	obj({ version, kind: lit("hello") }),
	/** `key`: 65 bytes, base64url. */
	obj({ version, kind: lit("turnOn"), ask: Ask, key: str({ pattern: "^[A-Za-z0-9_-]{87}$" }) }),
	obj({ version, kind: lit("turnOff"), ask: Ask }),
	obj({ version, kind: lit("takeAway"), over: Over }),
]);
export type PageMessage = Static<typeof PageMessage>;

/** What a push says. */
export const Push = obj({
	web_push: lit(8030),
	notification: obj({
		title: str(),
		body: str(),
		navigate: str(),
		tag: str(),
		data: obj({ tag: str(), place: opt(str()) }),
	}),
});

/** What `data` from a parent at `origin` says, `undefined`: nothing the page knows. */
export function readHostMessage(data: unknown, origin: string): HostMessage | undefined {
	const message = read<HostMessage>(data, HostMessage);
	return message?.kind === "hello" && !isAt(message.opens, origin) ? undefined : message;
}

const isAt = (address: string, origin: string) => URL.canParse(address) && new URL(address).origin === origin;

/** What `data` from a page says, `undefined`: nothing a host knows. */
export const readPageMessage = (data: unknown): PageMessage | undefined => read<PageMessage>(data, PageMessage);

/** `T` is the type of `schema`. */
function read<T>(data: unknown, schema: Schema): T | undefined {
	const { channel, message } = (data ?? {}) as { readonly channel?: unknown; readonly message?: unknown };
	return channel === CHANNEL && checkValue(schema, message) === undefined ? (message as T) : undefined;
}
