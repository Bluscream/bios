# BIOS guide

Click-through guides that show how to reach and change a BIOS setting, screen by screen.

**Open it:** https://bluscream.github.io/bios/

| Firmware | Guide |
|---|---|
| `E7C81IMS.160` | https://bluscream.github.io/bios/E7C81IMS.160/ |

Add settings to the link to get a guide for exactly those: `…/bios/<firmware>/#xmp=1&rebar=1`. Without a value (`#xmp`) the guide shows the way to the setting and the values to choose from.

- Every setting has a short key: `xmp`, `rebar`, `sb` (Secure Boot), `tpm`, `vtx`, `tcl`, `aspm24` ... It is the same on every board. The pages write it into their links, so choose a setting there and copy the link.
- `0` is Disabled or Off, `1` is Enabled or On, `auto` is Auto. Numbers stay as they are (`tcl=16`, `vdram=1.35`), other values are short too (`memfreq=2933`, `aspm1=l0sl1`).
- Long names work as well, in upper or lower case: `#extreme-memory-profile-xmp=enabled` or `#Fast Boot=off`. Older links stay valid, and the page changes the address to the short form.

`#goal=…` opens a whole goal instead: several settings in one guide, with restarts in between, what to check first, and how to see in Windows that it worked. There are `gaming` (Resizable BAR and XMP), `cpu`, `anticheat` (TPM and Secure Boot), `usbboot`, `uefi` (from Legacy to UEFI), `ahci` (from IDE or RAID to AHCI), `wake` (Wake-on-LAN) and `vm`. A goal stands alone in a link.

The start page asks for the setting first (`…/bios/#xmp=1`, or just `#xmp`) and then lists the boards. Boards that cannot change it are below, with the reason. A link that already names its settings opens the page at the list of boards.

A board's `data.json` holds what it can change in `settings`. `locked` holds known settings that nobody can change there: `state` is `hidden` (in the BIOS file, not on the screen) or `unsupported`.

## Development

### Boards

`<firmware>/data.json` and `<firmware>/img/` are made by a generator from a map of the BIOS that is kept outside this repository. Do not edit them by hand: the next run overwrites them. Texts, warnings and "needs" notes for the settings are in the generator's `texts.json`. Only write there what a picture, the manual or the help text of the BIOS proves.

A warning (`risk`) opens its guide with a page that must be read first. `needs` names a setting that must have a value before a line can be changed, and why: `grey`, `hidden`, or `fixed` when the BIOS only says "not available".

`button` is a second way to change a setting, with a big button in EZ Mode. The guide starts with it, and its step offers the way through the menu. A value that the list in the menu does not have only gets the button.

### Goals

`src/goals.js` defines each goal once, with the short keys of its settings. A board supplies the settings; if a needed one is missing, the pages say which. Facts about one board belong into `goals` in its `data.json` (generator: `texts.json`). `bootKey` is the key for the menu of drives, and `bootMenu` (`image`, `box`, `note`) its picture, if there is one.

### Link keys

`tools/link-keys.json` holds the short key of every setting, for all boards, and the short values that the generator's rule does not give. Links with them are shared, so never change a key or use it for another setting. A setting that means the same on two boards gets the same key on both. The generator stops when a key is missing or two values of a setting would be the same.

### Languages

The English texts are in the code and in `data.json`. `lang/<language>.json` holds the others, with the English text as the key; a missing one stays English. Names from the BIOS are not translated, because the screens show them in English. The tests list missing and unused texts. For a new language, add its file and a line in `src/i18n.js`. `?lang=de` in the address opens a page in German and counts for the whole visit in that tab; a choice from the list is kept in the browser.

### Manuals

Next to each `manuals/<id>.pdf`, an unchanged copy of the maker's file, is `<id>.json` with its details, sections and text, and `<id>/` with a picture of every page. `tools/index-manuals.py` makes the index, the list of all manuals (`manuals/index.json`) and `<firmware>/manual.json`, which says where a setting, a menu or a step is explained. To add a manual, see the top of that file.

### Pages

Static files without a build step; GitHub Pages serves the `master` branch, so a push is live about a minute later. Nothing is loaded from another site. Each page lists its modules in `<link rel="modulepreload">`; a test fails when the list no longer fits the imports. `src/old-browser.js` is a classic script in old syntax on purpose: it tells browsers that cannot run the modules so.

```sh
npm ci
npm run verify   # type check and tests
```
