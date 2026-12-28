// Who may still be told something, asked again right before each push.
import { type Ctx, callerKeyOf, type PersonId, until } from "@earendil-works/pi-roam/v1";
import { Gives, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import type { About } from "../contract.server.ts";
import type { Device } from "./devices.ts";

const PAGE = 200;

export async function isSignedIn({ person, signIn }: Device, ctx: Ctx): Promise<boolean> {
	const signIns = await ctx.get(SignIns, {});
	let after: string | undefined;
	do {
		const page = await signIns.rows.ofPersonByLastUse.page({ person }, PAGE, ctx, { after });
		if (page.items.some((row) => row.signIn === signIn)) return true;
		after = page.next;
	} while (after !== undefined);
	return false;
}

/** Whether `person` may know of it: reads the session's conversation, or has any role at the place. */
export async function mayKnow(person: PersonId, about: About, ctx: Ctx): Promise<boolean> {
	const callerKey = callerKeyOf({ kind: "person", person });
	if (about.kind === "session") {
		const { answer } = await ctx.get(SessionAccess, { session: about.session, callerKey });
		return (await until(answer, () => true, ctx))?.ticks.includes("read") === true;
	}
	const { answers } = await ctx.get(Gives, { workspace: about.place, callerKey });
	return (await until(answers, () => true, ctx))[about.place]?.ticks.includes("present") === true;
}
