// The Pi's VAPID keys are made anew only when the vault can't give the private one (a Pi restored without its vault's
// key); that they are kept otherwise is in finished.test.ts.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { Secrets } from "@earendil-works/pi-roam/v1/server/secrets";
import { KeyHolderKind, VapidKeys } from "../core/push/vapid-keys.ts";
import { asServer, startWorld } from "./world.ts";

it("makes new keys once the private one is lost", async () => {
	const world = await startWorld(["Unused."]);
	try {
		const key = await asServer(world, async (ctx) =>
			until((await ctx.get(VapidKeys, {})).publicKey, (key) => key !== "", ctx),
		);
		await asServer(world, async (ctx) => {
			const { thing } = await ctx.get(OneThing, { kind: KeyHolderKind.name });
			await (await ctx.get(Secrets, {})).keepOnly({ thing: thing.value }, ctx);
		});
		world.server = await world.server.restart(context);
		await asServer(world, async (ctx) => {
			const keys = await ctx.get(VapidKeys, {});
			const next = await until(keys.publicKey, (now) => now !== key, ctx);
			const header = await keys.authorization({ audience: "https://push.example.com" }, ctx);
			assert.ok(header.endsWith(`k=${next}`));
		});
	} finally {
		await world.server.close(context);
	}
});
