# Work on Pager

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page   # in a real browser; CHROMIUM_BIN names one it doesn't find
```

| Folder | What it has |
| --- | --- |
| `core/` | Devices, access, switches and sending. It knows no event |
| `types/` | The types of notifications, and the bell |
| `page/` | What people see |
| `spec/` | What Pager's page and an app around it say to each other |

`pi-roam plugin install .` installs your copy. After a change, `pi-roam apply` loads it into the running Pi.

Use your own Pi's `pi-roam` for this, not `npx pi-roam`: a Pi refuses a plugin folder that contains that same Pi, as
`node_modules` then does.
