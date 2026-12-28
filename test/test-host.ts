// A small app that shows a Pi in a frame and notifies in its place, by `spec/README.md` alone. Its page keeps what it
// heard, for the test to look at, and what it says next, for the test to set.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { PushAddress } from "../own.ts";

const page = (
	address: PushAddress,
) => `<!doctype html><meta name="viewport" content="width=device-width"><title>Host</title>
<style>body { margin: 0 } iframe { border: 0; width: 100vw; height: 100vh; display: block }</style>
<iframe></iframe>
<script>
const frame = document.querySelector("iframe");
const pi = new URLSearchParams(location.search).get("pi");
window.heard = [];
window.host = { name: "Mac", opens: location.origin + "/?show=", standing: "notAsked" };
window.answers = "granted";
const say = (message) => frame.contentWindow.postMessage({ channel: "pi-notifications", message: { version: 1, ...message } }, new URL(pi).origin);
window.hello = () => say({ kind: "hello", ...host });
addEventListener("message", ({ source, data }) => {
	if (source !== frame.contentWindow || data?.channel !== "pi-notifications" || answers === "silent") return;
	const { message } = data;
	heard.push({ ...message, inPress: navigator.userActivation.isActive });
	const { kind, ask } = message;
	if (kind === "hello") hello();
	if (kind === "turnOff") say({ kind: "turnedOff", ask });
	if (kind !== "turnOn") return;
	if (answers === "granted" || answers === "denied") host.standing = answers === "granted" ? "allowed" : "denied";
	if (answers === "granted") say({ kind: "turnedOn", ask, address: ${JSON.stringify(address)} });
	else say({ kind: "refused", ask, why: answers });
});
</script>`;

/** At `127.0.0.1`, as the test's Pi is: to a browser one site, so the frame has the Pi's sign-in, as below one domain. */
export async function testHost(address: PushAddress): Promise<{ readonly origin: string; close(): void }> {
	const server = createServer((_request, response) => {
		response.writeHead(200, { "content-type": "text/html" }).end(page(address));
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	// Cast: it listens at a port.
	const { port } = server.address() as AddressInfo;
	return {
		origin: `http://127.0.0.1:${port}`,
		close: () => {
			server.close();
			server.closeAllConnections();
		},
	};
}
