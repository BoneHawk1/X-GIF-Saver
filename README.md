_This README was written by Claude, Anthropic's AI model._

# GIF Saver for X

Save GIFs from X as actual `.gif` files.

X doesn't keep GIFs as GIFs. When someone posts one, X turns it into a short looping MP4, which is why "Save image" never works on them. This extension puts two small buttons on every GIF you see on x.com: **GIF** and **MP4**. Click one and the file goes to your Downloads folder.

![Demo: zooming in on the GIF and MP4 buttons in the top-right corner of a GIF on X, then clicking GIF until it says Saved](docs/demo.gif)

<sub>The buttons sit in the top-right corner of each GIF. Example post by [@irlmafuyu666](https://x.com/irlmafuyu666), quoting a GIF posted by [@shinypotato___](https://x.com/shinypotato___).</sub>

## Download

Get the latest version from the [Releases page](https://github.com/BoneHawk1/X-GIF-Saver/releases/latest). There's one zip per browser:

| Browser | Download |
| --- | --- |
| Chrome, Edge, Brave, Arc | [gif-saver-for-x-chrome.zip](https://github.com/BoneHawk1/X-GIF-Saver/releases/latest/download/gif-saver-for-x-chrome.zip) |
| Firefox 128 or newer | [gif-saver-for-x-firefox.zip](https://github.com/BoneHawk1/X-GIF-Saver/releases/latest/download/gif-saver-for-x-firefox.zip) |
| Safari on Mac, iPhone, iPad | [gif-saver-for-x-safari.zip](https://github.com/BoneHawk1/X-GIF-Saver/releases/latest/download/gif-saver-for-x-safari.zip) |

It isn't in the Chrome Web Store or on Firefox Add-ons, so you install it by hand. That takes about a minute.

## Install

### Chrome, Edge, Brave and Arc

1. Download the Chrome zip and unzip it. Keep the folder somewhere you won't clean up later, because the browser loads the extension from it.
2. Go to `chrome://extensions` (in Edge, `edge://extensions`).
3. Turn on **Developer mode**. The switch is in the top-right corner in Chrome and in the left sidebar in Edge.
4. Click **Load unpacked** and choose the unzipped folder, the one with `manifest.json` inside.
5. Optional: pin it from the puzzle-piece menu so the settings are one click away.

Chrome may warn you about developer-mode extensions when it starts. That happens with anything installed outside the Web Store, and you can dismiss it.

### Firefox

Firefox only keeps signed extensions after a restart, so you have two choices.

To try it out, open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and pick the Firefox zip. It works until you close Firefox.

To keep it installed, get it signed by Mozilla. It's free:

1. Sign in at [addons.mozilla.org/developers](https://addons.mozilla.org/developers/).
2. Choose **Submit a New Add-on**, then **On your own** (this keeps it unlisted).
3. Upload the Firefox zip. Mozilla usually signs it within a few minutes and gives you an `.xpi` file. Open that file in Firefox to install it.

If you're uploading your own fork, change the `id` under `browser_specific_settings` in `build.mjs` first. Mozilla won't sign two add-ons with the same ID.

If the buttons don't show up, click the extension's icon in the toolbar and press **Allow access**. Firefox sometimes asks for site access separately from the install.

### Safari

Apple only runs Safari extensions that are packaged inside an app. You need a Mac with Xcode (free in the App Store) to do that once.

1. Unzip the Safari zip.
2. Open Terminal and run this, pointing at the folder you just unzipped:
   ```sh
   xcrun safari-web-extension-converter ~/Downloads/gif-saver-for-x-safari --app-name "GIF Saver for X"
   ```
3. Xcode opens the new project. Pick the macOS scheme at the top of the window and press Run (⌘R). A small app window opens, and you can close it.
4. In Safari, turn on **Allow unsigned extensions**. On recent versions it's in Settings > Developer. On older ones, turn on "Show features for web developers" under Settings > Advanced, then use the Develop menu. Safari turns this off when it quits, so you'll need to redo this step after each restart unless you sign the app with an Apple developer account.
5. Open Safari Settings > Extensions, tick **GIF Saver for X**, and allow it on x.com.

For iPhone or iPad, pick the iOS scheme in step 3 and run it on your device. Then turn it on under Settings > Apps > Safari > Extensions.

## How to use it

1. Open [x.com](https://x.com) and scroll to a post with a GIF. They're the ones with the small "GIF" label.
2. Look for the **GIF** and **MP4** buttons in the top-right corner of the GIF.
3. Click **GIF** for a real `.gif` file. The button counts up to 100% while it converts, then says "Saved".
4. Click **MP4** for the original video file X stores. It saves right away.

Files are named after the post they came from, like `username-1866000000000000001.gif`, so you can always find the source again.

### GIF or MP4?

GIF works pretty much everywhere: Discord, forums, old chat apps, image editors, slide decks. The catch is size, since GIF is a 1987 format and a few seconds of video can easily be several megabytes.

MP4 is the file X actually serves. It's smaller and looks better, and most phones and messaging apps play it like a GIF. If you're reposting to X, use the MP4. X converts uploaded GIFs to video anyway.

## Settings

Click the extension's icon in your browser toolbar. You can change:

- GIF width: 320, 480 (the default) or 640 pixels, or the original size. Narrower GIFs are much smaller files.
- Frame rate: 10, 15 (the default), 20 or 25 frames per second.
- Whether the MP4 button shows up at all.

Changes take effect immediately, without reloading the page.

## Troubleshooting

### I don't see any buttons

Reload the X tab after installing. On Firefox and Safari, check that the extension is allowed on x.com (click its toolbar icon). Only GIFs get buttons. Regular videos don't.

### The GIF is huge

Set the width to 320 or the frame rate to 10 in settings, or use the MP4 button instead.

### A button says "Failed"

Hover over it to see why. Usually the post was deleted or the download dropped. Reload the page and try again.

## Privacy

The extension doesn't collect or send any data, and there's no server behind it. The conversion to GIF happens inside your browser. The only thing it downloads is the GIF's video file from X's own media server (video.twimg.com), which is the same file your browser was already playing.

It asks for these permissions:

- Access to x.com and twitter.com, to add the buttons
- Access to video.twimg.com, to download the clip
- Storage, to remember your settings

## Build it yourself

You need Node.js 18 or newer and the `zip` command. There are no packages to install.

```sh
git clone https://github.com/BoneHawk1/X-GIF-Saver.git
cd X-GIF-Saver
npm run build
```

This puts a ready-to-load folder and a zip for each browser in `dist/`.

| File | What it does |
| --- | --- |
| `src/content.js` | Finds GIFs on the page, adds the buttons, runs the conversion and saves the file |
| `src/gif-encoder.js` | The GIF encoder |
| `src/background.js` | Downloads the video from video.twimg.com |
| `src/popup.html`, `popup.js`, `popup.css` | The settings panel |
| `build.mjs` | Writes each browser's `manifest.json` and builds the zips |

The GIF encoder has no dependencies and is about 360 lines. It picks a separate 256-color palette for each frame and leaves out pixels that didn't change since the previous frame, which keeps files a good deal smaller.

### Publishing a new version

Bump `version` in `package.json` and push the commit. Then either open the Actions tab, pick **Release**, and press **Run workflow**, or tag the commit yourself:

```sh
git tag v1.0.1
git push origin v1.0.1
```

Either way, a GitHub Action builds the three zips and posts them on the Releases page. The download links above always point at the newest release.

## License

MIT. See [LICENSE](LICENSE). You can use, change and share the code, including in your own projects.

## Not affiliated with X

This is an independent project. X Corp. doesn't make or endorse it. X and Twitter are trademarks of X Corp.
