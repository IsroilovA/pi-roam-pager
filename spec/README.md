# Notifications for a page in a frame

A browser lets a page ask for notifications only when it isn't inside another site's frame. The page around it may. This
is how a Pi's page with Pager asks that page, its **host**, to show the notifications instead. Any app that shows Pis in
a frame can be one: it needs nothing of Pager's but this folder.

Pager still sends every push by itself, encrypted, to the browser's push service. The host's browser gives the address
for it, and the host's service worker shows it. The host's server has no part in it.

`schemas.ts` holds the messages, `conformance.json` how each side takes what the other says.

## Messages

Sent with `postMessage`, each as `{ channel: "pi-notifications", message }`, between the page and its direct parent. Every
message says its `version` (1) and its `kind`.

| Direction | Kind | Fields | Meaning |
| --- | --- | --- | --- |
| page → host | `hello` | | can you show notifications for this Pi? |
| host → page | `hello` | `name`, `opens`, `standing` | yes: what the person calls this Pi here, what a tap opens, and how it stands |
| page → host | `turnOn` | `ask`, `key` | turn them on, for pushes signed with this VAPID key |
| host → page | `turnedOn` | `ask`, `address` | they are: the push address |
| host → page | `refused` | `ask`, `why` | they aren't: `denied`, `dismissed` or `failed` |
| page → host | `turnOff` | `ask` | turn them off |
| host → page | `turnedOff` | `ask` | they are |
| page → host | `takeAway` | `over` | take these off the screen: `{ tag }` for one, `{ places }` for all about these places |

- **The page says `hello`** when it starts, each time someone comes back to it, and after each `turnOn`. A host answers
  each. It may also say `hello` by itself when something in it changed. The page goes by the latest.
- **Nobody answers:** then there is no host, and the page says that notifications don't work in a frame. It doesn't wait.
- **`standing`** is `allowed`, `notAsked`, or what is in the way: `denied`, `notOnHomeScreen`, `oldSystem` (Apple's before
  18.4) or `unsupported`.
- **`ask`** numbers what gets an answer. The answer has the same number.
- **What a side doesn't know** it ignores: another channel or version, another kind, a field that isn't as in
  `schemas.ts`.

## Turning on

- **The press counts for the host too, but only at once.** The page sends `turnOn` within the press. The host has to call
  `Notification.requestPermission()` right in its message handler, before it waits for anything.
- **The page also says `turnOn` at its start,** where notifications are on already: a browser may have changed the
  address. With permission given the host asks nobody.
- **One subscription for each Pi,** which means one service worker registration for each: a subscription belongs to one
  registration and one key. A host that has one for another key replaces it.

## What a tap opens

`opens` is the start of an address, at the host's own origin. The whole address of the page to open goes behind it,
percent-encoded as `encodeURIComponent` does it. `https://app.example.com/?show=` becomes
`https://app.example.com/?show=https%3A%2F%2Fpi.example.com%2Fat%2Fw%2F1`.

The address is in each push, whole, because Apple's browsers follow it without a service worker.

## The push

A Declarative Web Push. Where the browser shows it by itself, there is nothing to do. Elsewhere the service worker does:

```json
{
	"web_push": 8030,
	"notification": {
		"title": "Mac · Fix the login",
		"body": "Tests pass.",
		"navigate": "https://app.example.com/?show=https%3A%2F%2Fpi.example.com%2Fat%2Fw%2F1",
		"tag": "build",
		"data": { "tag": "build", "place": "1" }
	}
}
```

It shows the push in place of an earlier one with the same `tag`, and a tap opens `navigate`. `takeAway` names the `tag`
or the `place` in `data`. `place` may be missing.

## Whom to trust

- **The page** listens to its parent alone. The first `hello` it takes settles the host's origin, and from then on it
  talks to that origin only. Before that it says nothing but `hello`. A `hello` whose `opens` is at another origin than
  the host's own doesn't count.
- **Who may be a host** Pi decides, by whom it lets show its page in a frame (`frame-ancestors`).
- **The host** answers only the page in its frame, and only at an origin that it knows as a Pi of this person. It goes by
  the origin the browser says, never by what a message says. It gives a Pi its own subscription and no other, and opens
  nothing but that Pi for its taps: whoever has a push address and its key can send whatever they like.
- **When the person signs out of the host** or the Pi is no longer theirs, the host ends the subscription.
