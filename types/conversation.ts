// What a session's conversation says about its work: who asked for it, what came of it, and whom a word is for.
import {
	type Ctx,
	type EpochMs,
	type PersonId,
	type RequestId,
	type SessionId,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type ConversationKey, inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { type EntryRecord, RequestOutcomeOf } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, type EntriesQuery } from "@earendil-works/pi-roam/v1/sessions";

export type Conversation = { readonly session: SessionId; readonly conversation: ConversationKey };

/** The most Pi reads back at once. */
const PAGE = 100;

/**
 * The work after `from`, to its end at `to`: the people who asked for it, none where only plugins or other agents did,
 * and the agent's last words, "" without any. `undefined` while a request it raised since the last one asked is open: it
 * goes on once that is settled.
 */
export async function workBetween(
	of: Conversation,
	from: EpochMs,
	to: EpochMs,
	ctx: Ctx,
): Promise<{ readonly people: readonly PersonId[]; readonly words: string } | undefined> {
	const people = new Set<PersonId>();
	let isAsked = false;
	let words: string | undefined;
	for await (const entry of newestFirst(of, ctx)) {
		const message = entry.model?.[0];
		if (message !== undefined && message.timestamp > to) continue;
		if (message !== undefined && message.timestamp <= from) break;
		if (message?.role === "assistant")
			words ??= message.content.map((part) => (part.type === "text" ? part.text : "")).join("");
		if (!isAsked && entry.kind === "pi.things.request" && (await isOpen(entry, ctx))) return undefined;
		const author = inputAuthor(entry);
		if (author?.kind === "person") people.add(author.person);
		isAsked ||= author?.kind === "person" || author?.kind === "plugin" || author?.kind === "agent";
	}
	return { people: [...people], words: words ?? "" };
}

/** The last person who wrote to the agent, whoever else did since. */
export async function lastPerson(of: Conversation, ctx: Ctx): Promise<PersonId | undefined> {
	for await (const entry of newestFirst(of, ctx)) {
		const author = inputAuthor(entry);
		if (author?.kind === "person") return author.person;
	}
	return undefined;
}

async function isOpen({ data }: EntryRecord, ctx: Ctx): Promise<boolean> {
	// Cast: only Pi writes this kind.
	const { request } = data as { readonly request: RequestId };
	const { outcome } = await ctx.get(RequestOutcomeOf, { request });
	return (await until(outcome, () => true, ctx)).kind === "open";
}

async function* newestFirst({ session, conversation }: Conversation, ctx: Ctx) {
	const held = withTicks(await ctx.get(AgentConversation, { session, conversation }), "read");
	if (held === undefined) return;
	for (let before: Partial<Pick<EntriesQuery, "maxEntry">> = {}; ; ) {
		const page = await held.entries({ limit: PAGE, ...before }, ctx);
		// Cast: Durable's entries, which the contract leaves untyped.
		const items = page.items as EntryRecord[];
		yield* items.toReversed();
		const [oldest] = items;
		if (!page.more || oldest === undefined) return;
		before = { maxEntry: (oldest.id - 1) as EntryRecord["id"] };
	}
}
