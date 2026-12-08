# GIF Saver for X

A browser extension for Chrome, Firefox and Safari that adds **GIF** and **MP4** save buttons to every GIF on x.com (and twitter.com).

- **GIF** – converts the clip into a real, looping `.gif` file, right in your browser. Nothing is uploaded anywhere.
- **MP4** – saves the original file X serves. It's smaller and looks better. On X, GIFs are actually stored as short MP4 videos.

Files are named after the post, e.g. `someuser-1866000000000000001.gif`.

The toolbar icon opens settings: GIF width (320 / 480 / 640 / original), frame rate (10–25 fps), and whether to show the MP4 button.

## Install

Pre-built packages are in `dist/`: `gif-saver-for-x-<browser>-1.0.0.zip`, plus unzipped folders.

### Chrome, Edge, Brave, Arc
1. Unzip `gif-saver-for-x-chrome-1.0.0.zip`, or use the `dist/chrome` folder.
2. Go to `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the folder.

### Firefox (128 or newer)
- **Try it out:** go to `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and pick `dist/firefox/manifest.json` or the Firefox zip. Temporary add-ons are removed when Firefox restarts.
- **Keep it installed:** upload the Firefox zip to [addons.mozilla.org](https://addons.mozilla.org/developers/) as an *unlisted* add-on. Mozilla signs it for free, and you install the signed `.xpi` you get back.
- If the buttons don't appear, click the extension's toolbar icon and press **Allow access**. Firefox sometimes asks for site access separately.

### Safari (macOS, and iOS/iPadOS)
Safari extensions have to be wrapped in an app with Xcode on a Mac:
1. Install Xcode from the App Store.
2. Run:
   ```sh
   xcrun safari-web-extension-converter dist/safari --app-name "GIF Saver for X"
   ```
3. Xcode opens the generated project. Choose the macOS target (or iOS) and press **Run**.
4. In Safari: **Settings → Advanced →** check **Show features for web developers**. Then **Develop → Allow Unsigned Extensions**. You need to repeat this each time Safari restarts.
5. In **Settings → Extensions**, enable **GIF Saver for X** and allow it on x.com.

## Build from source

```sh
npm run icons   # optional: re-render the icons from tools/icon.svg (needs Playwright)
npm run build   # writes dist/chrome, dist/firefox, dist/safari and the zips
```

## How it works

| File | Role |
| --- | --- |
| `src/content.js` | Finds GIF videos on the page (`video.twimg.com/tweet_video/…`), adds the buttons, converts and saves |
| `src/gif-encoder.js` | Self-contained animated-GIF encoder (median-cut palettes, frame-diff transparency, LZW) |
| `src/background.js` | Downloads the MP4 from `video.twimg.com` using the extension's host permission |
| `src/popup.*` | Settings |
| `build.mjs` | Generates each browser's `manifest.json`: Chrome/Safari use a service worker, Firefox uses background scripts |

Permissions: `storage` for settings, plus access to x.com / twitter.com (to show the buttons) and video.twimg.com (to download the clip). No data is collected or sent anywhere.

If X changes its page layout, the button placement in `hostFor()` in `content.js` is the place to adjust.
