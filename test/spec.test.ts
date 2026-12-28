// Both sides of the protocol take and ignore what `spec/conformance.json` says, and a push and a tap are as it shows.
import assert from "node:assert/strict";
import { it } from "node:test";
import { checkValue } from "@earendil-works/pi-roam/v1";
import { payloadOf } from "../core/push/message.ts";
import cases from "../spec/conformance.json" with { type: "json" };
import { opensAt, Push, readHostMessage, readPageMessage } from "../spec/schemas.ts";

const { channel, toHost, toPage, taps, push } = cases;

it("takes and ignores what the cases say", () => {
	for (const [{ takes, ignores }, read] of [
		[toHost, readPageMessage],
		[toPage, (data: unknown) => readHostMessage(data, toPage.origin)],
	] as const) {
		for (const message of takes) {
			assert.deepEqual(read({ channel, message }), message);
			assert.equal(read({ channel: "other", message }), undefined);
		}
		for (const message of ignores) assert.equal(read({ channel, message }), undefined, JSON.stringify(message));
	}
	for (const data of [undefined, null, "hello", 1, []]) assert.equal(readPageMessage(data), undefined);
});

it("makes a push and an address as they show", () => {
	for (const { opens, page, address } of taps) assert.equal(opensAt({ name: "Mac", opens }, page), address);
	assert.equal(checkValue(Push, push), undefined);
	const { title, body, navigate, tag, data } = push.notification;
	assert.deepEqual(JSON.parse(payloadOf({ title, body, url: navigate, tag, place: data.place })), push);
});
