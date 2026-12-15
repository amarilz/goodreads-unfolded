# Goodreads Unfolded

A free Chrome extension that helps you find editions in your language, browse Goodreads recommendations, and compare book ratings with other readers.

## Install in Chrome

1. **Download the extension.** Open the [latest release](https://github.com/amarilz/goodreads-unfolded/releases/latest). Under **Assets**, click the ZIP named `goodreads-unfolded-v…zip`.

   <img src="docs/screenshots/download-zip.png" alt="GitHub Releases Assets with the Goodreads Unfolded ZIP highlighted" width="760">
2. **Unzip it.** On a Mac, double-click the ZIP. On Windows, right-click it and choose **Extract All**. Keep the extracted folder somewhere you can find it again.

   <img src="docs/screenshots/extract-zip.png" alt="macOS Finder showing the extracted Goodreads Unfolded folder and the original ZIP side by side in the file list" width="640">
3. **Open Chrome’s extensions page.** Type `chrome://extensions` in the address bar and press Enter. Turn on **Developer mode** in the top-right corner.

   ![Chrome Extensions page with the Developer mode switch in the top-right corner](docs/screenshots/developer-mode.png)
4. **Load the extension.** Click **Load unpacked** and select the extracted folder. Pick the folder that contains `manifest.json`.

   ![Chrome Extensions with Developer mode enabled and Load unpacked at the top left](docs/screenshots/load-unpacked.png)
5. **Try it on Goodreads.** Open a book page, or refresh it if it was already open. Click Chrome’s puzzle-piece icon and choose **Goodreads Unfolded**. Use the pin beside its name to keep it on your toolbar. Once pinned, click the green book icon to open the side panel.

   <img src="docs/screenshots/toolbar-click.png" alt="Chrome toolbar on Goodreads with an arrow pointing to the green Goodreads Unfolded icon" width="980">

## What you can do

Screenshots show the extension in Chrome with example data.

### Find editions and reviews in your language

On a book page, choose an **Edition language**, then click **Find editions**. Sign in to Goodreads if you want to switch a saved edition. The same panel can show reviews in your language first and filter the **Readers also enjoyed** grid.

<img src="docs/screenshots/book-editions.png" alt="Goodreads Unfolded side panel with Italian editions, review controls, and a related-book filter" width="510">

### Filter Choice Awards nominees

Open a Choice Awards **category**, then click **Find editions** in the panel. Goodreads Unfolded shows nominees with an edition in your chosen language. Click **Restore original list** to bring back the full grid.

<img src="docs/screenshots/choice-awards.png" alt="Choice Awards panel showing Italian editions found and the Restore original list button" width="510">

### Compare ratings with another reader

While signed in, open another reader’s Goodreads profile. The comparison shows reading overlap and rating agreement separately. Click **Show rated books** to see the books you both rated, with your stars side by side.

<img src="docs/screenshots/profile-comparison.png" alt="Profile comparison showing 3 percent reading overlap, 90 percent rating agreement, and five side-by-side ratings" width="640">

## Development

Run `npm test` to test the extension or `npm run package` to build a ZIP in `dist/`. The release workflow publishes the ZIP when a new version reaches `main`.

Goodreads Unfolded is an independent project.
