# Knowex User Guide

## 1. Welcome to Knowex

Knowex is a local-first research reading workspace. You can read papers and videos, save Evidence, keep Markdown notes, and optionally use AI, Exa, Zotero, and Memory when they help.

You can read local PDFs and write local notes without configuring any cloud service.

## 2. 5-Minute Quick Start

1. Choose a Workspace. This is the local folder where Knowex stores notes, Evidence images, Memory files, and its local index.
2. Open a document. Use Open File for PDF, PPT, or PPTX, or open a downloaded PDF attachment from Zotero Desktop.
3. Create Evidence. Select text, highlight or underline it, capture a page region, or add a page label.
4. Add a note. Give the Evidence a title, comment, tags, or study note in the right panel.
5. Continue your research. Ask AI about the current Evidence, search Exa for outside sources, or Remember important facts when Memory is enabled.

The core loop is:

```text
Open content
-> capture Evidence
-> add a note
-> Ask AI / Search Exa / Remember
```

## 3. Workspace and Local Data

The Workspace is a folder you choose and control. Knowex does not modify the source PDF. It saves its own research data beside it in the Workspace.

Typical Workspace contents:

- `notes/`: Markdown notes generated from document annotations and video records.
- `assets/`: saved Evidence images, including page region captures and video captures.
- `memory/`: Workspace-level Memory Markdown when Memory is enabled.
- `.knowex/`: local index, temporary capture files, workspace identity, and Trash metadata.

Markdown and images are the portable records. Local indexes are derived support data and can be rebuilt by the app.

## 4. Reading Documents

Knowex supports local PDFs. PPT and PPTX files can be converted for reading before they are opened in the document reader.

Reader tools include:

- paged and continuous scrolling;
- zoom in, zoom out, actual size, fit width, and fit height;
- horizontal and vertical split view;
- thumbnails and document outline when available;
- document search with fuzzy matching;
- read aloud for the current page or selected passage;
- light, sepia, and dark page themes.

The source document remains unchanged. Knowex stores its own annotations in the Workspace.

## 5. Evidence and Annotations

Evidence is the center of the Knowex workflow. An Evidence item can come from selected text, a highlight, an underline, a captured page region, or a page label.

Each saved item can have:

- a title;
- a note or learning comment;
- color;
- tags;
- selected text or an image attachment;
- page location;
- related AI chat, Exa search context, or Memory action.

Deleting an annotation moves it to Trash first. Deleted annotations can be restored for the retention period shown in the app.

Knowex projects saved annotations into Markdown notes so your research record stays readable outside the app.

## 6. Markdown Notes

Knowex writes document notes under `notes/`. Zotero documents keep their collection hierarchy when possible. Video records are written under `notes/videos/`.

The app owns marked sections inside those Markdown files for generated Evidence records. You can use the files as local research notes, but avoid editing managed markers unless you know what you are doing.

## 7. Ask AI

AI is optional. Configure AI connections in Settings only if you want to ask questions about Evidence.

Text questions may send the selected Evidence text, your note, page number, current question, and relevant annotation chat history to the active AI connection.

Image questions send images only when the current Evidence image or explicitly attached screenshots are included. Knowex has a separate image capability check, because a text-capable model may not understand images.

Knowex does not automatically upload the whole PDF, the whole Workspace, Zotero data, or API keys to an AI provider.

Custom and relay endpoints receive the content you send to them. Remote custom endpoints must use HTTPS. Local compatible services can use the explicit localhost path.

## 8. Exa Search

Exa is not AI chat. It is a separate search and content retrieval service for papers, preprints, and research web pages.

You can start Exa from:

- **Tools → Exa Literature Search** in the header;
- selected text;
- a saved Evidence item;
- the Exa area in the annotation panel.

Search controls include academic-first or web scope, year range, language preference, and result count. Exa highlights are source excerpts returned by Exa, not AI summaries.

Fetching readable Markdown content makes a second Exa request. Current Exa results and fetched content are temporary in the active window unless a future version adds explicit persistence.

Exa results are not automatically sent to AI.

## 9. Zotero

Knowex can read downloaded PDF attachments from Zotero Desktop through Zotero's local connection. Zotero Desktop must be running, and local application access must be enabled in Zotero settings.

Knowex can import Zotero metadata, notes, and annotations into the Workspace when you choose those options. It groups Zotero files under their collection hierarchy where possible.

The local Zotero connection is read-only. Knowex does not edit `zotero.sqlite` directly.

Optional Zotero Web API write-back is separate. It requires a Zotero user ID and a dedicated Web API key with write permission. Knowex writes back only when you explicitly choose export and confirm.

## 10. Memory

Memory is optional and disabled by default. It is for long-term facts and preferences that you want Knowex to recall across documents.

When enabled, you can use Remember on Evidence to save important knowledge. Memory Center lets you inspect, search, correct, forget, purge, rebuild derived indexes, and review activity.

Memory facts are stored in local Markdown. The search index is derived support data and can be rebuilt from Markdown.

AI Memory injection is a separate setting. When it is enabled, recalled Memory may be added to AI requests as bounded context. Current Evidence remains the primary context.

Background Memory extraction is also separate and disabled by default. If you enable it, eligible persisted content is sent only to the AI connection you select for extraction.

## 11. Video

Video mode supports Bilibili, YouTube and local files. Keep timestamps, regions, frames and Q&A notes. Bilibili uses its official player; enter the current seconds before taking notes. Choose local files with Open local video; they stay in their original location. There is no real-time translation.

Expand Recognize image text (OCR) in a snapshot note or video context to select an existing image API. Review the result before appending it to the note or using it in a video question. Existing notes and the active chat connection are preserved. Only the explicitly recognized or attached image is sent to the selected API.

## 12. Privacy and Security

Knowex is local-first:

- local reading and notes do not require cloud services;
- the source PDF is not modified;
- API credentials are stored through the app's secure credential flow and are not displayed back to the renderer;
- AI, Exa, and Zotero credentials are independent;
- Memory is disabled by default;
- background Memory extraction is disabled by default;
- no whole-document upload happens automatically.

Cloud services receive only the requests you explicitly make: AI questions, Exa searches or content fetches, and confirmed Zotero Web API write-back.

## 13. Current Limitations

Current limitations include:

- no automatic whole-document AI upload;
- no automatic cloud knowledge base or collaboration sync;
- no general OCR workflow for all PDF pages;
- no EPUB reader;
- no complete native PDF annotation write-back;
- no direct Zotero database write;
- Exa results are not persistently saved and are not automatically summarized by AI;
- image understanding depends on the configured AI model passing the image capability check.

## 14. Troubleshooting

If AI cannot use images, run the image capability check for the active connection and confirm the model supports image input.

If Exa returns no results, check the API key, relax filters, try English terminology, or switch from academic-first to web scope.

If Zotero shows no documents, start Zotero Desktop, enable local application access, and confirm the PDF attachments are downloaded.

If Memory does not return expected facts, confirm Memory is enabled, inspect Memory Center, and rebuild the derived index if needed.

To find local data paths, open the local file paths view from the app tools.

To reopen this introduction, use Settings -> Help -> Show Getting Started or Help -> Getting Started.

## 15. Tips and Shortcuts

- Open file: `Ctrl+O`
- Open from Zotero: `Ctrl+Shift+O`
- Toggle document panel: `Ctrl+Shift+L`
- Toggle annotation panel: `Ctrl+Shift+R`
- Capture region: `Ctrl+Shift+S`
- Highlight text: `Ctrl+Shift+H`
- Add page label: `Ctrl+Shift+N`
- Memory Center: `Ctrl+Shift+M`
- Settings: `Ctrl+,`
- Previous / next page: `Alt+Left` / `Alt+Right`

Use Evidence as your unit of work. Capture the smallest useful claim, figure, passage, or timestamp, then decide whether it needs a note, AI explanation, Exa search, or Memory.
