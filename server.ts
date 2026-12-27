// The plugin on the server: a core that knows no event (`core/`), and the types of notifications, added as another
// plugin adds its own (`types/`).
import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { PersonsRemoved } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { NotificationTypes } from "./contract.server.ts";
import { Devices, serveDevices } from "./core/devices.ts";
import { serveMyDevices } from "./core/my-devices.ts";
import { servePager } from "./core/pager.ts";
import { servePlaceSettings } from "./core/place-settings-server.ts";
import { serveVapidKeys } from "./core/push/vapid-keys.ts";
import { serveSender } from "./core/sender.ts";
import { serveServiceWorker } from "./core/service-worker.ts";
import { ShowText } from "./core/show-text.ts";
import { serveTypes } from "./core/types.ts";
import { serveWatching } from "./core/watching.ts";
import { pagerPlugin } from "./plugin.ts";
import { AgentMessage, serveAgentMessage } from "./types/agent-message.ts";
import { Failed, serveFailed } from "./types/failed.ts";
import { Finished, FinishedForAgent, FinishedForPlugin, serveFinished } from "./types/finished.ts";
import { NeedsYou, serveNeedsYou } from "./types/needs-you.ts";
import { serveRecentSessions } from "./types/recent-sessions.ts";

export default defineFacet((host, self) => {
	self.contribute(Preferences, [ShowText]);
	self.contribute(NotificationTypes, [NeedsYou, Finished, Failed, AgentMessage, FinishedForPlugin, FinishedForAgent]);
	serveTypes(host);
	serveVapidKeys(host);
	serveDevices(host);
	serveWatching(host);
	servePlaceSettings(host);
	serveSender(host);
	servePager(host);
	serveMyDevices(host);
	serveServiceWorker(host);
	contribute(host, pagerPlugin.id("forget"), (own) => {
		const devices = own.get(Devices, {});
		own.contribute(PersonsRemoved, async (persons, ctx) => {
			await devices.forget({ persons: [...persons] }, ctx);
		});
	});

	serveRecentSessions(host);
	serveFinished(host);
	serveFailed(host);
	serveNeedsYou(host);
	serveAgentMessage(host);
});
