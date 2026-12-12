# Goodreads Unfolded

A Chrome side panel for finding, comparing, and switching book editions on Goodreads.

## Install

1. Download and extract the `goodreads-unfolded-vX.Y.Z.zip` asset from [GitHub Releases](https://github.com/amarilz/goodreads-unfolded/releases).
2. Open `chrome://extensions` in Chrome 116 or later, turn on **Developer mode**, and click **Load unpacked**. Select the extracted folder containing `manifest.json`.
3. Pin **Goodreads Unfolded** from the Extensions menu. Open or reload a Goodreads book page, then click the extension icon.

Chrome loads the extension directly from this folder. Finding editions requires access to Goodreads. To switch editions, sign in and make sure Goodreads offers an edition switch for the book on your shelves.

## Features

- **Find and compare editions.** Choose an **Edition language** and click **Find editions** to start a search. English is the default, and Chrome remembers your preference on this device. Paperback is selected when available. Otherwise, all formats in the selected language are shown. Results are ordered newest first, with undated editions at the bottom. Goodreads Unfolded reuses results when you return to the same book tab. Use **Reload editions** to fetch a fresh list.
- **Switch editions.** The panel asks for confirmation before changing the edition saved to your Goodreads shelves. It then verifies that Goodreads shows the new edition as the one in use.
- **Show preferred-language reviews first.** On a book page, use **Show English reviews first**, or the equivalent for your preferred language. The extension fetches matching reviews from Goodreads, including ones absent from the original list, and displays them above it. Other reviews stay visible and duplicates are hidden. Use **Load more reviews** to fetch another page or **Restore review order** to return to the original view.
- **Browse related books in a grid.** On a book page, the **Readers also enjoyed** section shows its recommendations in rows. Use **Find English editions**, or the equivalent for your preferred language, to show matching editions and hide the other books. **Restore original recommendations** brings the full grid back.
- **Filter Choice Awards nominees by language.** Open a Choice Awards category and use **Find editions** to filter **All Nominees**. Matching books show the cover and link for the selected language and keep their original order. Goodreads shelf buttons still refer to the original nominees. Books without a matching edition are hidden. Books that could not be verified stay visible and are retried on the next search. **Restore original list** cancels a search or undoes the changes. Completed checks are reused until you reload or leave the page, including when you switch languages.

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
