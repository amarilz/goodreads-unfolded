# Goodreads Unfolded

A free Chrome extension that helps you find editions in your language, browse Goodreads recommendations, and compare book ratings with other readers.

## Install in Chrome

1. **Download the extension.** Open the [latest release](https://github.com/amarilz/goodreads-unfolded/releases/latest). Under **Assets**, click the ZIP named `goodreads-unfolded-v…zip`.
2. **Unzip it.** On a Mac, double-click the ZIP. On Windows, right-click it and choose **Extract All**. Keep the extracted folder somewhere you can find it again.
3. **Open Chrome’s extensions page.** Type `chrome://extensions` in the address bar and press Enter. Turn on **Developer mode** in the top-right corner.
4. **Load the extension.** Click **Load unpacked** and select the extracted folder. Pick the folder that contains `manifest.json`.
5. **Try it on Goodreads.** Open a book page, or refresh it if it was already open. Click Chrome’s puzzle-piece icon and choose **Goodreads Unfolded**. Use the pin beside its name to keep it on your toolbar.

## What you can do

Screenshots show the extension in Chrome with example data.

### Find editions and reviews in your language

On a book page, choose an **Edition language**, then click **Find editions**. Sign in to Goodreads if you want to switch a saved edition. The same panel can show reviews in your language first and filter the **Readers also enjoyed** grid.

<img src="docs/screenshots/book-editions.png" alt="Goodreads Unfolded side panel with Italian editions, review controls, and a related-book filter" width="510">

### Filter Choice Awards nominees

Open a Choice Awards **category**, then click **Find editions** in the panel. Goodreads Unfolded shows nominees with an edition in your chosen language. Click **Restore original list** to bring back the full grid.

<img src="docs/screenshots/choice-awards.png" alt="Choice Awards panel showing Italian editions found and the Restore original list button" width="510">

### Compare ratings with another reader

While signed in, open another reader’s Goodreads profile. The comparison appears automatically. Click **Show rated books** to see the books you both rated, with your stars side by side.

<img src="docs/screenshots/profile-comparison.png" alt="Profile comparison showing six books rated by both readers, 83 percent affinity, and side-by-side ratings" width="640">

## Development

Run `npm test` to test the extension or `npm run package` to build a ZIP in `dist/`. The release workflow publishes the ZIP when a new version reaches `main`.

Goodreads Unfolded is an independent project.
