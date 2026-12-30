# BIOS guide

Click-through guides that show how to reach and change a BIOS setting, screen by screen.

**Open it:** https://bluscream.github.io/bios/

| Firmware | Guide |
|---|---|
| `E7C81IMS.160` | https://bluscream.github.io/bios/E7C81IMS.160/ |

Add settings to the link to get a guide for exactly those: `…/bios/<firmware>/#setting=value`.

The start page asks for the setting first (`…/bios/#setting=value`) and then lists the boards. Boards that cannot change it are below, with the reason.

A board's `data.json` holds what it can change in `settings`. `locked` holds known settings that nobody can change there: `state` is `hidden` (in the BIOS file, not on the screen) or `unsupported`.

## Development

Each board's manual is in `manuals/`, an unchanged copy of the maker's file, listed in `manuals/manuals.json`.

Static files without a build step; GitHub Pages serves the `master` branch.

```sh
npm ci
npm run verify   # type check and tests
```
