// The texts people read.
import { formatTime } from "@earendil-works/pi-roam/v1";
import { pagerPlugin } from "./plugin.ts";

export const messages = pagerPlugin.messages({
	en: {
		// A place's switches.
		placeTitle: "Notifications",
		placeNote: "These apply to everyone here.",
		placeHidden: "Disabled here: no notifications here and below.",
		tickRead: "See which notifications are on",
		tickEdit: "Switch notifications on and off",

		// The agents' tool.
		toolsTitle: "Pager",
		toolsNote: "Agents can notify everyone who can see their session.",
		toolsHidden: "Disabled here: agents here and below can't send notifications.",
		toolNotify: "Send notifications",

		// A person's own settings.
		mineTitle: "Notifications",
		thisDevice: "Notifications on this device",
		test: "Send a test",
		testGone: "Notifications on this device were turned off. Turn them on again.",
		testFailed: "Couldn't send the test. Try again later.",
		showText: "Show previews",
		showTextWhere: "On all your devices",
		types: "Notification types",
		otherDevices: "Other devices",
		aBrowser: "A browser",
		lastUsed: (at: number) => `Last used ${formatTime(at, { dateStyle: "medium" })}`,
		remove: "Remove",
		removeName: (name: string) => `Remove ${name}`,
		removeAsk: (name: string) => `Remove ${name}?`,
		removeWhat: "It stays signed in but gets no more notifications.",

		// Why this device can't have them.
		inApp: "Open Pi in a browser to turn on notifications.",
		inFrame: "Open Pi directly, at its own https address, to turn on notifications.",
		insecure: "Open Pi at an https address to turn on notifications.",
		notOnHomeScreen: "Add this page to your Home Screen from the Share menu, then turn on notifications there.",
		oldSystem: "Update to iOS or iPadOS 18.4 to turn on notifications.",
		unsupported: "Open Pi in Chrome, Edge, Firefox or Safari, not in a private window.",
		denied: "Allow notifications in your browser or device settings.",
		dismissed: "Allow notifications when your browser asks.",
		subscribeFailed: "Couldn't turn on notifications. Check your connection and try again.",
	},
});
