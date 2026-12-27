// Who may still be told something, asked again right before each push.
import { type Ctx, callerKeyOf, type PersonId, type SessionId } from "@earendil-works/pi-roam/v1";
import { SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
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

export async function maySee(person: PersonId, session: SessionId, ctx: Ctx): Promise<boolean> {
	const access = await ctx.get(SessionAccess, { session, callerKey: callerKeyOf({ kind: "person", person }) });
	return access.answer.value?.ticks.includes("read") === true;
}
