// Another plugin, for the tests: it adds a type of notification and tells the voters when a poll closed.
import { arr, defineFacet, method, obj, PersonId, plugin } from "@earendil-works/pi-roam/v1";
import { type NotificationType, NotificationTypes, Pager } from "pi-roam-pager/contract.server";

const pollsPlugin = plugin("example.polls");

const PollClosed: NotificationType = {
	name: pollsPlugin.id("closed"),
	title: "A poll closed",
	description: "When you voted in it.",
	on: true,
};

export const Polls = pollsPlugin.local("polls", {
	version: 1,
	params: {},
	members: { close: method(obj({ voters: arr(PersonId) })) },
});

export default defineFacet((host, self) => {
	self.contribute(NotificationTypes, [PollClosed]);
	host.serve(Polls, (_params, own) => {
		const pager = own.get(Pager, {});
		return {
			close: ({ voters }, ctx) =>
				pager.notify(
					{
						type: PollClosed.name,
						audience: { kind: "people", people: voters },
						title: "Lunch",
						message: "Pizza won.",
						open: "/at/w/poll",
					},
					ctx,
				),
		};
	});
});
