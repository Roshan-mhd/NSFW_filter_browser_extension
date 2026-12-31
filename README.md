# Thirst Trap - NSFW Filter

A Manifest V3 browser extension with an on-device visual classifier and a
local keyword-based text filter. Detected explicit images, GIFs, and readable
video frames are covered with the project's `meme.gif`; matching text is
replaced with a randomly selected silly word.

## Features

- Scans page images, GIFs, and accessible video frames with NSFWJS and a
  packaged MobileNetV2 model.
- Covers detected media with `public/meme.gif`.
- Replaces matching English profanity and explicit terms in page text with
  words such as "pickle", "waffle", and "banana".
- Saves the image and text filter switches in browser extension storage.
- Performs classification and text matching locally; it does not send content
  to a separate moderation service.

The text filter is a keyword list, not a semantic classifier. It may miss
terms or replace a matched word in a non-explicit context. Protected video
streams may not expose frames for scanning, and visual classification is not
perfect.

## Requirements

- Node.js 18 or newer and npm, to build from source.
- A Chromium-based browser with Manifest V3 support, such as Google Chrome or
  Opera.

## Download and build

Download the source from GitHub (or clone your repository), then run:

```sh
npm install
npm run build
```

Vite writes the loadable extension to `dist/`. The build output is generated
and ignored by Git; rebuild it whenever the source changes.

## Install in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked**.
4. Select this project's `dist` folder.
5. Reload any pages you want the content filters to run on.

## Install in Opera

1. Open `opera://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked**.
4. Select this project's `dist` folder.
5. Reload any pages you want the content filters to run on.

After rebuilding, return to the extensions page, click the extension's reload
button, and reload the pages being filtered.

## Permissions

The extension requests:

- **Website access for HTTP and HTTPS sites** (`http://*/*` and `https://*/*`):
  required to inject the scanner into pages and fetch cross-origin images for
  local analysis. To scan automatically across sites, grant access to all
  websites in the browser's site-access prompt.
- **Storage**: saves the image and text filter switch preferences.
- **Web-accessible model and GIF files**: lets pages load the packaged
  MobileNetV2 model and replacement image. These are extension assets, not
  additional website permissions.

It does not request tab-history or browsing-history permissions. Browser
internal pages and local `file://` pages are not included in the HTTP/HTTPS
matches.

## Data handling

The MobileNetV2 model is packaged with the extension. Image classification and
text matching run in the browser. For images hosted on another origin, the
extension service worker fetches the image from its source site (with browser
credentials) so the local classifier can read it. The image bytes and page
text are not sent to a third-party moderation API.

## How it works

- `src/App.jsx` renders the popup and stores switch changes with
  `chrome.storage.local`.
- `src/content.js` runs in matching page frames, watches for media, loads the
  local NSFWJS model, and positions the meme overlay over detected media.
- `src/background.js` fetches supported remote raster images for local
  classification, with an 8 MB size limit.
- `src/text-filter.js` walks page text nodes, replaces local keyword matches,
  and observes later page mutations. Form fields, editable regions, code, and
  script/style content are skipped.
- `vite.config.js` builds the popup, content script, and service worker into
  the extension-compatible `dist/` layout.

## Development

```sh
npm install
npm run dev
```

`npm run dev` serves the popup UI preview. To test extension behavior, build
the project with `npm run build` and load `dist/` as an unpacked extension.

There is not currently an automated browser end-to-end test suite.

## Repository notes

`node_modules/`, generated `dist/`, local environment files, logs, and editor
or operating-system files are excluded by `.gitignore`. The source model,
icons, and `public/meme.gif` are required project assets and should remain in
the repository.

No project license is included. Choose and add a license before granting
others permission to reuse or redistribute the project.
