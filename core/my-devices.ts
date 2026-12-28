// Serves a person their devices: always the caller's own, by the sign-in Pi says is calling, never one the page names.
import {
	allow,
	constant,
	deny,
	type FacetHost,
	forbidden,
	invalid,
	type PersonId,
	type PiRoamPrincipal,
	type SignInId,
	untilAborted,
} from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { Pager } from "../contract.server.ts";
import { messages } from "../messages.ts";
import { MyDevices } from "../own.ts";
import { pagerPlugin } from "../plugin.ts";
import { Devices } from "./devices.ts";
import { VapidKeys } from "./push/vapid-keys.ts";
import { Sender, type Told } from "./sender.ts";
import { Watching } from "./watching.ts";

/** More sign-ins than one person has. */
const SIGN_INS_MAX = 500;
const NONE: readonly never[] = [];

const TEST: Told = { source: "Pi", about: "Notifications work.", open: "/", tag: pagerPlugin.id("test") };

export function serveMyDevices(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		MyDevices,
		(_params, _principal, { person }, self) => {
			const devices = self.get(Devices, {});
			const keys = self.get(VapidKeys, {});
			const sender = self.get(Sender, {});
			const watching = self.get(Watching, {});
			const pager = self.get(Pager, {});
			const signIns = self.liveQuery(
				self.get(SignIns, {}).rows.ofPersonByLastUse,
				{ person },
				{ first: SIGN_INS_MAX },
			);
			const cleared = self.events<{ tag: string }>();
			self.onLive(async (ctx) => {
				const listening = await pager.cleared.on(({ value }) => {
					if (value.person === person) cleared.emit({ tag: value.tag });
				}, ctx);
				try {
					await untilAborted(ctx);
				} finally {
					listening.stop();
				}
			});
			const own = (signIn: SignInId) => {
				if (devices.byPerson.value[person]?.some((device) => device.signIn === signIn) !== true)
					throw invalid("args", "pager: not a device of yours");
				return { signIn };
			};
			return {
				key: keys.publicKey,
				devices: self.derive([devices.byPerson, signIns], ([byPerson, { rows }]) =>
					rows.flatMap(({ signIn, label, lastUsedAt }) => {
						const device = byPerson[person]?.find((device) => device.signIn === signIn);
						return device === undefined ? [] : [{ signIn, label, lastUsedAt, opens: device.opens }];
					}),
				),
				watched: self.derive([watching.byPerson], ([byPerson]) => byPerson[person] ?? NONE),
				cleared,
				register: ({ address, host }, ctx) => {
					const { admittedOrigin: origin } = ctx;
					if (origin === undefined) throw forbidden("pager: a device registers from a page");
					return devices.put({ signIn: signInOf(ctx.principal), person, address, origin, host }, ctx);
				},
				remove: ({ signIn }, ctx) => devices.remove(own(signIn), ctx),
				test: async ({ signIn }, ctx) => {
					const handed = await sender.send({ ...own(signIn), told: TEST }, ctx);
					if (handed.kind === "sent") return null;
					const isGone = handed.kind === "gone";
					throw invalid("args", `pager: the test was not sent: ${isGone ? "gone" : handed.why}`, {
						message: messages.message(isGone ? "testGone" : "testFailed"),
					});
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(
					principal.kind === "person"
						? allow<{ person: PersonId }>({ person: principal.person })
						: deny("pager: only people have devices"),
				),
		},
	);
}

/** One object serves all devices of a person, so only the call says which. */
function signInOf(principal: PiRoamPrincipal | undefined): SignInId {
	if (principal?.kind !== "person" || principal.signIn === undefined)
		throw forbidden("pager: a device registers with a sign-in of its own");
	return principal.signIn;
}
