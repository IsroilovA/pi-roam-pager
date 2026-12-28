// What a push says fits into one, and Markdown reads as words.
import assert from "node:assert/strict";
import { it } from "node:test";
import { payloadOf } from "../core/push/message.ts";
import { opensAt } from "../spec/schemas.ts";
import { plainText } from "../types/plain-text.ts";

/** As long as it gets: through an app, where it is written percent-encoded. */
const URL = opensAt({ name: "", opens: "https://app.example.com/?show=" }, `https://pi.example.com${"/x".repeat(250)}`);
const message = (title: string, body: string) =>
	payloadOf({ title, body, url: URL, tag: "t".repeat(200), place: "p".repeat(36) });

it("cuts what is too long between characters, and fits one push", () => {
	for (const text of ["a", "é", "語", "🙂", '"', "\n", "\u0007"]) {
		const payload = message(text.repeat(5000), `x${text.repeat(5000)}`);
		assert.ok(Buffer.byteLength(payload) <= 3993, `${JSON.stringify(text)}: ${Buffer.byteLength(payload)}`);
		assert.ok(payload.isWellFormed());
	}
	assert.equal(JSON.parse(message("Hi", "Done.")).notification.body, "Done.");
});

it("shows Markdown's words", () => {
	assert.equal(
		plainText("# Done\n\nThe **tests** `pass`, see [the PR](https://x.y/1).\n\n- one\n- two\n\n```sh\nrm x\n```"),
		"Done\nThe tests pass, see the PR.\n• one\n• two\nrm x",
	);
	assert.equal(plainText("a < b & c, snake_case"), "a < b & c, snake_case");
});
