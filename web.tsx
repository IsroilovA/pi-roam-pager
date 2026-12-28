// The plugin in Pi's page: the agents' tool's switch, a person's own settings, the bell in a session's
// composer, and what every page does.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ChatBubbleIcon, CheckRow, pageHold } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { preferenceSection } from "@earendil-works/pi-roam/v1/web/preferences";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { messages } from "./messages.ts";
import { Bell } from "./page/bell.tsx";
import { MyNotifications } from "./page/my-notifications.tsx";
import { PageHold } from "./page/page-hold.tsx";
import { pagerPlugin } from "./plugin.ts";
import { TOOLS, ToolsKind } from "./types/agent-message-switch.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	pageHold(self, PageHold);
	switchesPage(self, ToolsKind, {
		title: messages.message("toolsTitle"),
		icon: ChatBubbleIcon,
		makeRow: CheckRow,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		switches: TOOLS,
		labels: { notify: { label: messages.message("toolNotify") } },
	});
	composerPart(self, { slot: "controls", part: pagerPlugin.id("bell"), component: Bell });
	preferenceSection(self, {
		name: "notifications",
		title: messages.message("mineTitle"),
		icon: ChatBubbleIcon,
		component: MyNotifications,
	});
});
