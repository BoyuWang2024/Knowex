# Knowex

Knowex is a Windows-first, local-first research document reader. Open a PDF or a statically converted PPT/PPTX, select any visible page region, and keep that exact image together with its page anchor, annotation, and optional vision-AI conversation.

The project deliberately does **not** replace Zotero, upload full documents, run OCR, or build a cloud knowledge base. Its MVP validates one workflow well:

> read → select a page region → save the original PNG → annotate or ask AI → keep a portable Markdown record

## Current MVP

- PDF.js-based PDF reading with paged/continuous reading, debounced pinch zoom, fit-to-width, fit-to-height, split view, and page themes;
- PPT/PPTX import through a local LibreOffice conversion to PDF;
- drag-to-select capture over the rendered page, with confirm/cancel;
- paged and continuous reading modes, fit-to-width, and Ctrl/trackpad-pinch zoom;
- Zotero-style selection popup, eight-color highlights and underlines, locked annotation modes, screenshots, and positioned page notes;
- reader navigation with thumbnails, annotations, document outline, full-document text search, and read-aloud;
- local PNG assets, annotations, tags, and Markdown notes;
- automatic draft saving when changing annotations, plus a 30-day annotation Trash;
- configurable global capture shortcut and isolated capture staging directory;
- current-region visual Q&A through the OpenAI Responses API;
- read-only Zotero Local API attachment picker with background metadata refresh while Knowex is running;
- parent-metadata-aware Zotero attachment titles, optional Zotero note/annotation import, and confirmed Web API export to a child note;
- Zotero collections shown as their original collapsible hierarchy and projected into matching Obsidian-style nested Markdown folders;
- first-run onboarding and a reusable **Help → Getting Started** guide;
- resizable three-column desktop layout.

## Requirements

- Windows 10 or newer;
- Node.js 22+ and npm for development;
- LibreOffice in `PATH` or its default Windows install location for PPT/PPTX import;
- Zotero Desktop with local API access enabled for Zotero import;
- an OpenAI API key only if you want visual Q&A.

## Run locally

```bash
npm install
npm run dev
```

`npm run dev` checks the Electron runtime before launch and repairs a missing runtime registration automatically. If an interrupted dependency download leaves Electron incomplete, run `npm run repair:electron` after the network is available.

## Updating

There are two different update workflows:

- **Installed Windows app:** download the newer Knowex installer and run it over the existing installation. You do not need Node.js or `npm install`. The installer uses the same app identity, so app settings and the separately selected workspace remain in place.
- **Source checkout:** after pulling changes, run `npm install` only when `package.json` or `package-lock.json` changed. npm is incremental and keeps dependencies that are already correct. For code-only updates, `npm run dev` is enough.

Knowex does not yet include an online auto-updater; adding one requires a signed release and a stable release feed.

Before the first capture, choose a workspace folder from **Workspace**. Knowex creates:

```text
Workspace/
  assets/regions/YYYY-MM-DD/*.png
  notes/*.md
  notes/Zotero/<collection path>/*.md
  .knowex/tmp/
  .knowex/imports/*.pdf
  .knowex/index.json
```

## Use

1. Choose **Workspace** and select an empty folder or an existing Knowex workspace.
2. Choose **Open file** and select a PDF, PPT, or PPTX. For Zotero, choose **Zotero** and then an attachment.
3. Navigate to a page and choose **Select region**. Drag over the page, then confirm.
4. Select PDF text to open the color popup, choose highlight or underline, and then choose a color. Use the toolbar highlight/underline buttons for repeated locked-mode annotation, or enable **Page note** and click anywhere on a page.
5. Add a title, annotation, color, and comma-separated tags. Changing annotations or closing the editor saves the draft automatically; **Save and Finish** remains available for an explicit save.
6. Optionally configure the AI provider in **Settings**, ask a question about a screenshot or text annotation, and save the answer into Markdown.

Use **Tools → Local File Paths** to view the workspace, Markdown directory, capture temporary directory, Trash index, and current document note path, or reveal them in Explorer.

Deleted annotations enter **Trash** in the annotation sidebar. They can be restored for 30 days; permanent deletion and the 30-day cleanup remove any associated screenshot file. Configure the global in-document capture shortcut and exit-time temporary-file cleanup under **Settings → Capture and sync**. The shortcut brings Knowex to the foreground and starts its page-region tool; it does not replace the Windows screenshot shortcut.

For zooming, use `Ctrl + mouse wheel` or a touchpad pinch gesture over the reader. A normal wheel/trackpad scroll remains reserved for continuous reading.

The reader context menu provides copy, read-aloud-from-here, zoom, fit, split-view, and page navigation commands. Keyboard shortcuts include `H`/`U` for locked highlight/underline mode, `Page Up`/`Page Down` for paging, and `Esc` to leave a tool or stop read-aloud. See [docs/READER_CAPABILITIES.md](docs/READER_CAPABILITIES.md) for the implemented surface and remaining compatibility work.

### Connect Zotero

1. Start Zotero Desktop and keep it running.
2. In Zotero, open **Edit → Settings → Advanced**.
3. Enable **Allow other applications on this computer to communicate with Zotero**.
4. Return to Knowex, choose **Zotero**, then **Check Again / 重新检测**.

Knowex first checks `http://localhost:23119/api/` and explains whether Zotero is stopped, local access is disabled, or the connection is ready. A `403 Forbidden` response means step 3 has not been enabled. The integration is read-only and never accesses `zotero.sqlite` directly.

When automatic Zotero refresh is enabled, Knowex checks the Local API every 20 seconds while the app is visible. Newly saved Zotero PDFs appear in the left library with their collection hierarchy; opening an item copies the PDF into the Knowex workspace and creates its Markdown note under `notes/Zotero/<collection path>/`. This refresh observes the same local library updated by Zotero Connector; it does not modify or inject code into the Connector extension.

When opening a Zotero attachment, Knowex asks whether to import existing Zotero notes/annotations and whether to export existing Knowex annotations. Import uses the read-only Local API. Export is a separate, explicit write action through the Zotero Web API and requires a user ID plus a dedicated API key with personal-library write access in **Settings → Zotero write-back**. Knowex exports to one child note and updates that note on later exports.

The Open and Sync dialog appears for the first choice only. That choice becomes the default for later Zotero files. Right-click an item in the Zotero collection tree to override the synchronization behavior for that one file.

See [docs/GETTING_STARTED.md](docs/GETTING_STARTED.md) for the concise first-use guide.

API keys are encrypted with Electron `safeStorage` when the operating system supports it. Only the annotation evidence explicitly submitted by the user is sent to the configured model endpoint. Model discovery only reads model lists; text and image capability tests are separate user actions and may create small provider API requests. See [docs/AI_CONNECTIONS.md](docs/AI_CONNECTIONS.md) for endpoint, key-rotation, custom relay, and CLI rules.

## Build

```bash
npm run test
npm run build
npm run package:win
```

The Windows installer is written to `release/`.

## Architecture and scope

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the module contract and [docs/STRUCTURE_AUDIT.md](docs/STRUCTURE_AUDIT.md) for the latest review. The most important rule is that the React renderer has no direct file-system, Zotero, conversion, or credential access; those capabilities live in focused main-process services behind typed IPC.

## Status

This is an early internal-test MVP. PDF region capture and local persistence are the primary path. PPT conversion, Zotero availability, and AI access depend on local third-party software or services and surface explicit errors when unavailable.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). Please keep changes within the MVP boundary unless a proposal explicitly expands it.

## License

[MIT](LICENSE)
