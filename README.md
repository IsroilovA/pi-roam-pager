# Pager

Get notified on your phone and computer when an agent needs you, fails or is done, even while Pi is closed. A plugin for
[Pi Roam](https://pi.dev/roam), with no extra app to install.

## Install

```sh
pi-roam plugin install git:github.com/IsroilovA/pi-roam-pager
```

Or use **Add plugin** on your Pi's Plugins page.

## Turn it on

On each device, open your settings, then **Notifications**, and turn on **Notifications on this device**.

- **iPhone and iPad:** add Pi to your Home Screen first and open it from there. Needs iOS or iPadOS 18.4.
- **Android and computers:** use Chrome, Edge, Firefox or Safari.

Your Pi needs an `https` address, for example your own domain, a tunnel or Tailscale Serve. On the computer it runs on,
`localhost` works too.

## What you get

**The bell.** While an agent works, press the bell beside Send to be notified once, when it's done or failed.

**Without asking:**

| Notification | When | At first |
| --- | --- | --- |
| **Needs you** | Something new is in your Inbox | on |
| **Failed** | An agent you wrote to failed | on |
| **Sent you a message** | You asked an agent to notify you, such as when a build is done | on |
| **Finished** | An agent is done with what you asked for | off |

Choose which ones you want in the same settings. They apply to you alone, on all your devices.

## Good to know

- You aren't notified about a session you're looking at, on any device.
- Turn off **Show previews** to keep what was said off your lock screen.
- Notifications are encrypted. The push service of your browser's maker sees when one was sent, not what it says.
- Pi's desktop app and Radius can't show notifications. Open Pi in a browser, at its own `https` address.
- Pager also works in [Gangway](https://github.com/IsroilovA/gangway)'s app. Turn it on there in each Pi.
- To stop agents from sending you messages, open a place's settings, then **Agent tools**, **Pager**.

## For developers

- [Notify people from your own plugin](docs/notification-types.md)
- [Show notifications from an app that has Pi in a frame](spec/README.md)
- [Work on Pager](CONTRIBUTING.md)

## Thanks

Pager builds on [Alerts](https://github.com/jan-bures/pi-roam-plugins/tree/main/alerts) by Jan Bureš and
[Reach](https://github.com/ronsanzone/pi-roam-plugins/tree/main/plugins/reach) by Ron Sanzone, and through it on Pi Pocket
by Tanner Middleton. [What came from where](THIRD_PARTY_NOTICES.md).

Unofficial, not made by Earendil. [MIT](LICENSE).
