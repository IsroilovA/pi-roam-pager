// The plugin in Pi's page: a place's switches, the agents' tool's, a person's own settings, and what every page does.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ChatBubbleIcon, CheckRow, pageHold, thingPage } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { preferenceSection } from "@earendil-works/pi-roam/v1/web/preferences";
import { SettingsKind } from "./core/place-settings.ts";
import { messages } from "./messages.ts";
import { MyNotifications } from "./page/my-notifications.tsx";
import { PageHold } from "./page/page-hold.tsx";
import { PLACE_READ, PlaceSettings, PlaceSettingsMake } from "./page/place-settings.tsx";
import { TOOLS, ToolsKind } from "./types/agent-message-switch.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	pageHold(self, PageHold);
	thingPage(self, SettingsKind, {
		title: messages.message("placeTitle"),
		icon: ChatBubbleIcon,
		views: [],
		configuration: true,
		make: { component: PlaceSettingsMake },
		settings: { component: PlaceSettings, read: PLACE_READ },
		hiddenLine: messages.message("placeHidden"),
	});
	switchesPage(self, ToolsKind, {
		title: messages.message("toolsTitle"),
		icon: ChatBubbleIcon,
		makeRow: CheckRow,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		switches: TOOLS,
		labels: { notify: { label: messages.message("toolNotify") } },
	});
	preferenceSection(self, {
		name: "notifications",
		title: messages.message("mineTitle"),
		icon: ChatBubbleIcon,
		component: MyNotifications,
	});
});
