// What an encrypted push says. One form for every browser, Declarative Web Push's: Apple's show it and open its page by
// themselves, which is reliable there where a service worker's tap is not; in the others the service worker does both.

export type PushMessage = {
	readonly title: string;
	readonly body: string;
	/** The page a tap opens, as a whole address. */
	readonly url: string;
	readonly tag: string;
	/** The place it is about: a page takes it away once someone looks at that. */
	readonly place: string | undefined;
};

/** More than phones show. With both, every character needing four bytes, a push stays under its limit of 4 KB. */
const TITLE_MAX = 150;
const BODY_MAX = 400;

export function payloadOf({ title, body, url, tag, place }: PushMessage): string {
	return JSON.stringify({
		web_push: 8030,
		notification: {
			title: cut(title, TITLE_MAX),
			body: cut(body, BODY_MAX),
			navigate: url,
			tag,
			data: { url, tag, place },
		},
	});
}

/** At most `max` characters, none of them a control character but a line break. */
function cut(text: string, max: number): string {
	const characters = [...text.replace(/[^\P{Cc}\n]/gu, " ").trim()];
	return characters.length <= max ? characters.join("") : `${characters.slice(0, max - 1).join("")}…`;
}
