// What the plugin's page and agents call on its server, and what they share with other plugins' contract.
import {
	arr,
	bool,
	EpochMs,
	method,
	obj,
	opt,
	PersonId,
	Server,
	SessionId,
	SignInId,
	type Static,
	str,
	VIEW_ID_PATTERN,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { pagerPlugin } from "./plugin.ts";
import { Host } from "./spec/schemas.ts";

/** A type of notification's name. */
export const TypeName = str({ pattern: VIEW_ID_PATTERN });

/** A page of this Pi, as a path: never an outside address, also not one a browser would read as `//host`. */
export const PiPath = str({ max: 500, pattern: "^/(?![/\\\\])[!-~]*$" });

/** What a notification says, under the name of the session or the plugin it comes from. */
export const SAID = {
	title: opt(str({ min: 1, max: 200 })),
	/** Left out: the type's title. */
	message: opt(str({ min: 1, max: 4000 })),
	/** The page a tap opens. Left out: the place it is about. */
	open: opt(PiPath),
};

/**
 * Where a browser is reached, from its push service. Only the browsers' own push services are allowed (Google, whose
 * Chrome has two, Mozilla, Microsoft, Apple): any other address would let a guest make the Pi send requests inside its
 * owner's network.
 */
export const PushAddress = obj({
	endpoint: str({
		max: 2048,
		pattern:
			"^https://(fcm\\.googleapis\\.com|jmt17\\.google\\.com|([a-z0-9-]+\\.)+(push\\.services\\.mozilla\\.com|notify\\.windows\\.com|push\\.apple\\.com))/[!-~]+$",
	}),
	/** The browser's public key: 65 bytes, base64url. */
	p256dh: str({ pattern: "^[A-Za-z0-9_-]{87}=?$" }),
	/** The browser's shared secret: 16 bytes, base64url. */
	auth: str({ pattern: "^[A-Za-z0-9_-]{22}={0,2}$" }),
});
export type PushAddress = Static<typeof PushAddress>;

/**
 * One of the caller's devices: a browser they are signed in on. `label` is its sign-in's, "" for an unknown browser;
 * `opens` its host's, "" where the browser itself notifies.
 */
const MyDevice = obj({ signIn: SignInId, label: str(), lastUsedAt: EpochMs, opens: str() });
export type MyDevice = Static<typeof MyDevice>;

/** The signed-in person's devices, one object for all of them: a call's sign-in says which one calls. */
export const MyDevices = pagerPlugin.remote("my-devices", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ person: PersonId }),
	state: {
		/** The Pi's public VAPID key, base64url; "" until it is made. */
		key: str(),
		devices: arr(MyDevice),
		/** The sessions they look at now, on any device. */
		watched: arr(WorkspaceId),
	},
	methods: {
		/** Turns the calling device on, or renews what is known of it. */
		register: method(obj({ address: PushAddress, host: opt(Host) })),
		remove: method(obj({ signIn: SignInId })),
		test: method(obj({ signIn: SignInId })),
	},
	events: { cleared: obj({ tag: str() }) },
});

/** Held by a page while it is visible: holding it is all it says. */
export const VisiblePage = pagerPlugin.remote(
	"visible-page",
	{ version: 1, params: {}, hostAddress: () => Server(), admission: obj({}), state: {} },
	{ linger: false },
);

/** The types of notifications, as a person's settings list them. */
export const TypeList = pagerPlugin.remote("type-list", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { types: arr(obj({ name: str(), title: str(), description: opt(str()), on: bool() })) },
});

/** The caller's bell in a session: they are told once when its agent is done, whatever their switches say. */
export const Bell = pagerPlugin.remote("bell", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({ person: PersonId }),
	state: { on: bool() },
	methods: { press: method(obj({ on: bool() })) },
});

/** What the calling agent has to say to people who may see its session. */
export const AgentNotifications = pagerPlugin.remote("agent-notifications", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	state: {},
	methods: {
		/** `to` left out: the last person who wrote in `conversation`. Refused where nobody did. */
		notify: method(obj({ ...SAID, conversation: ConversationKey, to: opt(arr(PersonId)) })),
	},
});
