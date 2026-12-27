// Another plugin (`polls/`) adds a type of notification and notifies with it through `contract.server.ts`, on a real Pi.
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { refused } from "@earendil-works/pi-roam/v1/testing";
import { TypeList } from "../own.ts";
import { Polls } from "./polls/server.ts";
import { pushServices, testBrowser } from "./push-services.ts";
import { asServer, notify, onPage, PLUGIN, startWorld, turnOn } from "./world.ts";

/** The other plugin as its author has it, with ours as an npm package. */
const POLLS = mkdtempSync(join(tmpdir(), "pi-roam-pager-polls-"));
cpSync(fileURLToPath(new URL("./polls/", import.meta.url)), POLLS, { recursive: true });
writeFileSync(join(POLLS, "package.json"), '{ "dependencies": { "pi-roam-pager": "0.1.0" } }');
cpSync(PLUGIN, join(POLLS, "node_modules", "pi-roam-pager"), { recursive: true });
process.on("exit", () => rmSync(POLLS, { recursive: true, force: true }));

it("lists another plugin's type and shows its notification under that plugin's title", async () => {
	const services = pushServices();
	const world = await startWorld(["Unused."], [POLLS]);
	try {
		const phone = testBrowser("one");
		const own = await turnOn(world, world.owner, phone);
		const types = await onPage(world, own, async (ctx) => (await ctx.get(TypeList, {})).types.value);
		assert.deepEqual(types.at(-1), {
			name: "example.polls.closed",
			title: "A poll closed",
			description: "When you voted in it.",
			on: true,
		});
		const people = [world.owner.person];
		await asServer(world, async (ctx) => (await ctx.get(Polls, {})).close({ voters: people }, ctx));
		await services.received(1);
		const [shown] = phone.shown(services);
		assert.deepEqual([shown?.title, shown?.body], ["Polls: Lunch", "Pizza won."]);
		assert.equal(new URL(shown!.navigate).pathname, "/at/w/poll");

		const said = { audience: { kind: "people", people } as const, title: "Lunch" };
		await refused(notify(world, { ...said, type: "example.nobody.closed" }), "invalid");
		for (const open of ["https://example.com", "//example.com", "/\\example.com", "at/w/1"])
			await refused(notify(world, { ...said, type: "example.polls.closed", open }), "invalid");
		assert.equal(services.pushes.length, 1);
	} finally {
		await world.server.close(context);
		services.close();
	}
});
