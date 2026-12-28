# Notify people from your plugin

Your plugin adds a type of notification to Pager and notifies people with it. Everyone then has a switch for it, and
Pager takes care of devices, access, sending and trying again.

## Set up

In `plugin.json`, name Pager under `requires`: `["aisroilov.pager"]`. In `package.json`, add it to your `dependencies`:
`"pi-roam-pager": "github:IsroilovA/pi-roam-pager"`. The contract is for your server facet only.

## Add a type and use it

```ts
// server.ts
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { type NotificationType, NotificationTypes, Pager } from "pi-roam-pager/contract.server";
import { pollsPlugin } from "./plugin.ts";

const PollClosed: NotificationType = {
	name: pollsPlugin.id("closed"),
	title: "A poll closed",
	on: true,
};

export default defineFacet((host, self) => {
	self.contribute(NotificationTypes, [PollClosed]);
	host.serve(PollsStore, (_params, own) => {
		const pager = own.get(Pager, {});
		return {
			close: async ({ workspace, poll, voters }, ctx) => {
				await pager.notify(
					{
						type: PollClosed.name,
						people: voters,
						about: { kind: "place", place: workspace },
						title: "Lunch",
						message: "Pizza won.",
						tag: poll,
					},
					ctx,
				);
				return null;
			},
		};
	});
});
```

A whole small plugin is in Pager's repository, `test/polls/`.

## What to say

| Field | Meaning |
| --- | --- |
| `type` | A type you added. An unknown one is refused |
| `people` | Whom to tell |
| `about` | `{ kind: "session", session }` or `{ kind: "place", place }`: only those of them who may read the session, or have a role at the place, are told. Left out: your plugin |
| `always` | `true` tells also those who switched your type off, for something they asked for themselves |
| `title`, `message` | Shown after the name of the place, or of your plugin where there is none. Someone who turned previews off sees only that name and your type's title, so never put anything private in those |
| `open` | The page a tap opens, a path in this Pi. Left out: the place |
| `tag` | A name of your own, shared by all your types. A later notification with the same tag takes the place of the earlier one |
| `at` | When it happened. Left out: now |

Someone looking at the session is not notified.

**Calling again is safe with `tag` and `at`:** nobody is told a tag twice for the same time or an older one. So after a
restart, call it for whatever happened lately instead of keeping a record of your own. What is over an hour old is
ignored.

`notify` answers once the notifications are stored; sending goes on after it, over restarts too. It doesn't say who got
one.

When it is over, for example the poll was reopened, take it away again by its tag, from everyone who was told or only from
some (`people`):

```ts
await pager.clear({ type: PollClosed.name, tag: poll }, ctx);
```
