# BIOS guide

Click-through guides that show how to reach and change a BIOS setting, screen by screen.

**Open it:** https://bluscream.github.io/bios/

| Firmware | Guide |
|---|---|
| `E7C81IMS.160` | https://bluscream.github.io/bios/E7C81IMS.160/ |

Add settings to the link to get a guide for exactly those: `…/bios/<firmware>/#setting=value`. Join several with `&`. Without a value (`#setting`) the guide shows the way to the setting and the values to choose from.

The start page asks for the setting first (`…/bios/#setting=value`, or just `#setting`) and then lists the boards. Boards that cannot change it are below, with the reason. A link that already names its settings opens the page at the list of boards.

A board's `data.json` holds what it can change in `settings`. `locked` holds known settings that nobody can change there: `state` is `hidden` (in the BIOS file, not on the screen) or `unsupported`.

## Development

### Languages

The English texts are in the code and in `data.json`. `lang/<language>.json` holds the others, with the English text as the key; a missing one stays English. Names from the BIOS are not translated, because the screens show them in English. The tests list missing and unused texts. For a new language, add its file and a line in `src/i18n.js`. `?lang=de` in the address opens a page in German.

### Manuals

Next to each `manuals/<id>.pdf`, an unchanged copy of the maker's file, is `<id>.json` with its details, sections and text, and `<id>/` with a picture of every page. `tools/index-manuals.py` makes the index, the list of all manuals (`manuals/index.json`) and `<firmware>/manual.json`, which says where a setting, a menu or a step is explained. To add a manual, see the top of that file.

Static files without a build step; GitHub Pages serves the `master` branch.

```sh
npm ci
npm run verify   # type check and tests
```
