# Goodreads Unfolded

A Chrome side panel for finding, comparing, and switching book editions on Goodreads.

## Install

1. Open `chrome://extensions` in Chrome 116 or later.
2. Turn on **Developer mode**, click **Load unpacked**, and select this folder.
3. Pin **Goodreads Unfolded** from the Extensions menu. Open or reload a Goodreads book page, then click the extension icon.

Chrome loads the extension directly from this folder. Finding editions requires access to Goodreads. To switch editions, sign in and make sure Goodreads offers an edition switch for the book on your shelves.

## Use

The panel loads editions of the book in the active tab. It starts with Italian and selects Paperback when available. If there are no paperbacks, it shows all formats for the selected language. Editions appear newest first, with undated editions at the bottom.

Before changing an edition, the panel asks for confirmation. It then verifies on Goodreads that the selected edition is now in use.

## Development

- `src/background.js` opens the side panel from the toolbar icon.
- `src/goodreads.js` reads Goodreads pages and handles edition switching in the tab.
- `src/editions.js` handles filtering and sorting.
- `panel.html`, `panel.css`, and `src/panel.js` make up the side panel.

Run `npm test` to check the edition rules. The tests require no additional dependencies. After making changes, reload the extension in Chrome and refresh the Goodreads tab.

This project is independent and is not affiliated with Goodreads.
