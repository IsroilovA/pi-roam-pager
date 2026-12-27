// Markdown as a notification can show it: its words, without the marks.
import { Marked, type Tokens } from "@earendil-works/pi-roam/v1/server";

const marked = new Marked();

/** More than a notification shows. */
const MAX = 2_000;

export function plainText(markdown: string): string {
	return marked
		.lexer(markdown.slice(0, MAX))
		.map((token) => textOf(token as Tokens.Generic))
		.join("\n")
		.replace(/\s*\n\s*/g, "\n")
		.trim();
}

function textOf(token: Tokens.Generic): string {
	if (token.type === "list") return (token as Tokens.List).items.map((item) => `• ${textOf(item)}`).join("\n");
	if (token.type === "table") {
		const { header, rows } = token as Tokens.Table;
		return [header, ...rows].map((row) => row.map(({ text }) => text).join(" · ")).join("\n");
	}
	if (token.type === "br") return "\n";
	if (token.tokens !== undefined) return token.tokens.map((inner) => textOf(inner as Tokens.Generic)).join("");
	return token.type === "hr" || token.type === "def" ? "" : (token.text ?? "");
}
