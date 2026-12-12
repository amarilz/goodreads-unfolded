# Goodreads Unfolded

A Chrome side panel for finding, comparing, and switching book editions on Goodreads.

## Install

1. Download and extract the `goodreads-unfolded-vX.Y.Z.zip` asset from [GitHub Releases](https://github.com/amarilz/goodreads-unfolded/releases).
2. Open `chrome://extensions` in Chrome 116 or later, turn on **Developer mode**, and click **Load unpacked**. Select the extracted folder containing `manifest.json`.
3. Pin **Goodreads Unfolded** from the Extensions menu. Open or reload a Goodreads book page, then click the extension icon.

Chrome loads the extension directly from this folder. Finding editions requires access to Goodreads. To switch editions, sign in and make sure Goodreads offers an edition switch for the book on your shelves.

## Use

The panel loads editions of the book in the active tab. Choose an **Edition language** in the panel. English is the default, and Chrome remembers your preference on this device. The panel selects Paperback when available. If there are no paperbacks, it shows all formats for the selected language. Editions appear newest first, with undated editions at the bottom.

Before changing an edition, the panel asks for confirmation. It then verifies on Goodreads that the selected edition is now in use.

## Choice Awards

Open a Choice Awards category and choose an edition language, and use **Find editions** to filter **All Nominees**. Matching books show the preferred-language cover and link in the original order. Goodreads shelf buttons remain visible and refer to the original nominated editions. Books without an edition listed in the selected language are hidden. Books that could not be checked stay visible. Use **Restore original list** to undo the changes or stop a search in progress. Completed checks are reused until you reload or leave the page, including when you switch languages. Unverified books are checked again the next time you run the filter.

## Development

- `src/background.js` opens the side panel from the toolbar icon.
- `src/goodreads-catalog.js` reads edition data from Goodreads. `src/goodreads.js` handles edition switching, and `src/awards.js` filters the Choice Awards grid.
- `src/editions.js` handles filtering and sorting.
- `panel.html`, `panel.css`, and `src/panel.js` make up the side panel.

Run `npm test` to check the edition rules. The tests require no additional dependencies. After making changes, reload the extension in Chrome and refresh the Goodreads tab.

## Release

Update the matching version in `manifest.json` and `package.json`, then merge the changes into `main`. The Release workflow tests the extension, packages it, and publishes a GitHub Release with a `vX.Y.Z` tag and the ZIP attached. Existing releases are skipped. The workflow can also be started manually on `main`.

Run `npm run package` to create the same ZIP locally in `dist/`. The packaging command requires Node.js and `zip`.

This project is independent and is not affiliated with Goodreads.
