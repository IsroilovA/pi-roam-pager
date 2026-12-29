## [Unreleased]

### Fixed

- A page error on a device that never had notifications on, such as an iPhone with Pi open in Safari.

## [0.3.0]

Made anew without a migration: uninstall Pager, install it again and turn notifications on once more on each device.

### Added

- A bell beside Send while an agent works: you are notified once when it is done or failed.

### Changed

- Notifications go to the person they are for, no longer to everyone who may see the session.
- The switches are each person's own, in their settings.
- **Finished** is off at first.
- Agents can name whom to notify, and are told not to announce that they finished.
- For plugins, version 2 of the contract: a notification names its `people` and what it is `about`, in place of
  `audience`, and Pager checks that they may know of a place too; `always` is new, `cleared` is gone.

### Fixed

- An approved tool call, an answer without words or several people asking in a run of over an hour left out a finish.
- An agent stopped in the middle of its words counted as finished.
- A session that is slow or broken held up the notifications of the others, and old failures started their sessions.

### Removed

- The switches of a project or a session, and the agents' tools for them.
- **Answered an automation** and **Answered another agent**.

## [0.2.0]

### Added

- Notifications in apps that show Pi in a frame and notify in its place, such as Gangway's: `spec/`.

### Changed

- Everyone has to turn notifications on once more.

## [0.1.0]

### Added

- Notifications in any browser and as a Home Screen app, turned on per device in a person's own settings.
- Types of notifications: an agent needs you, finished, failed, sent you a message, or
  answered an automation or another agent.
- A switch for each type, for the whole Pi and overridden in a project or a session.
- **Show previews**, a test, and the list of your devices.
- A tool for agents to send a notification.
- `contract.server`: other plugins add types of notifications and notify people.
