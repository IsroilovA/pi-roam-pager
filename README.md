# Pager

> **Early version.** It works in desktop Chrome. Phones, iPhones above all, Safari, Firefox and Edge haven't been tried
> yet.

A plugin for [Pi Roam](https://pi.dev/roam) that notifies you on your phone and computer when an agent finishes, fails
or needs you. It works in any browser with notifications, also while Pi is closed; there is no app to install.

It is unofficial and not made by Earendil.

## Install

```sh
pi-roam plugin install git:github.com/IsroilovA/pi-roam-pager
```

Or use **Add plugin** on your Pi's Plugins page.

## Turn it on

On each device, open your settings (your name in the title bar), **Notifications**, and turn on **Notifications on this
device**.

| Device | What it needs |
| --- | --- |
| iPhone, iPad | iOS or iPadOS 18.4. Add Pi to the Home Screen (Share, **Add to Home Screen**) and turn it on there |
| Android | Chrome, Edge, Firefox or Samsung Internet |
| Computer | Chrome, Edge, Firefox or Safari |
| [Gangway](https://github.com/IsroilovA/gangway)'s app | The same as above, with Gangway in Pi's place. Turn it on in each Pi. Its notifications start with the Pi's name |

Your Pi must be open at an `https` address: your own domain, a tunnel, Tailscale Serve. On the computer it runs on,
`localhost` will do. It doesn't work

- in Pi's desktop app: open Pi in a browser there;
- through Radius, which shows your Pi inside its own page, where browsers allow no notifications. The address Radius
  gives your Pi directly signs nobody in, so you need another `https` way to reach it.

The settings say what is in the way on the device you are on.

A browser notifies you once: through the app or at the Pi's own address, wherever you turned it on last.

## What you are notified about

| Notification | When an agent | At first |
| --- | --- | --- |
| **Needs you** | puts something new in your Inbox | on |
| **Failed** | fails in a session where you were the last person to write; not when someone stops it | on |
| **Sent you a message** | notifies you because you asked it to, for example once a build is done | on |
| **Finished** | is done with what you asked for, its subagents too | off |

**The bell** beside Send, there while an agent works, notifies you once when it is done or failed, whoever asked. It goes
by itself, also when someone stops the agent; press it again to take it back. You see it once notifications are on for
one of your devices.

What a schedule or another agent asked for tells nobody that it finished. Ask the agent to notify you when there is
something to report.

The switches are in your settings, **Notifications**. They are yours alone, and the same on all your devices.

- An agent isn't done while something it asked people is open or a subagent still works; the bell waits too.
- You are only notified about what you may see, on the devices you are signed in on.
- You aren't notified about a session you have open in front of you, on any device. Looking at a session takes its
  notifications away on your other devices with Pi open; a request's go once it is answered. iPhones may keep them.
- With **Show previews** off, a notification shows only where it comes from and its type.
- To take the tool to notify you from agents, open a place's Settings, **Agent tools**, **Pager**.

## Privacy

Each notification is encrypted for your browser and goes through its maker's push service (Google, Apple, Mozilla or
Microsoft), which sees when something was sent, not what. An app around Pi gets no copy. If the service is down, Pager tries again for up to an hour.

## Other plugins

Your plugin can add its own kind of notification, with a switch in everyone's settings:
[docs/notification-types.md](docs/notification-types.md).

## Apps that show Pis in a frame

Such an app can notify in Pager's place, where browsers don't let a frame do it: [spec/](spec/README.md).

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page   # in a real browser; CHROMIUM_BIN names one it doesn't find
```

`core/` knows devices, access, switches and sending, and no event; `types/` has the types of notifications and the bell;
`page/` is what people see. `spec/` is what Pager's page and an app around it say to each other.

`pi-roam plugin install .` installs your copy, and after a change `pi-roam apply` loads it into the running Pi. Use your
own Pi's `pi-roam`, not `npx pi-roam` here: a Pi refuses a plugin folder that contains that same Pi, as `node_modules`
then does.

## Thanks

The service worker, how pages work with it and their tests come from
[Alerts](https://github.com/jan-bures/pi-roam-plugins/tree/main/alerts) by Jan Bureš, the list of push services from
[Reach](https://github.com/ronsanzone/pi-roam-plugins/tree/main/plugins/reach) by Ron Sanzone, which has it from Pi
Pocket by Tanner Middleton. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
