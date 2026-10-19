# Knowex User Guide

Knowex brings documents, screenshots, notes and questions into one reading workspace. Start with a local file, then configure AI, OCR, research search or Memory when needed. Reading PDFs and saving local notes do not require an AI account.

## Save your first note

1. Choose a dedicated local workspace for Knowex records. It can be separate from your source documents.
2. Select **Open File** for a PDF, or **Add folders** in the Library to keep several directories available. PPT/PPTX reading requires LibreOffice and uses a static PDF conversion.
3. Select text for a highlight or underline. For a figure, choose **Capture Region**, draw a selection and save it.
4. Open **Notes** and enter a title, annotation and tags. Changes save automatically; switching documents waits for the current note draft to save.
5. Configure an AI connection and open **Ask** to discuss that evidence. **Excerpt to note** adds an answer to the note while retaining the conversation.

The header combines **File, Window, Tools and Help** with Read / watch, Notes, Ask and Search. Reopen this guide through **Help → User Guide**, or choose **Help → Getting Started** for the five-step introduction.

## Library, tabs and reading positions

The Library contains Zotero, local folders and recent documents. **Add folders** accepts multiple directories. Expand one to browse PDF/PPT/PPTX files. Refresh rereads its contents; removing a folder link leaves files and saved notes intact.

Each document opens in a tab. Switching restores its page, zoom, selected note and workspace view. Closing a tab does not delete records: reopen it from Recents. Each workspace restores its own tab list; closing every tab leaves an empty reader on the next launch.

- With a tab focused, Left/Right, Home and End select tabs; Delete closes one.
- **Ctrl+Tab / Ctrl+Shift+Tab** switch documents, **Ctrl+W** closes the current tab and **Ctrl+Shift+W** closes the app window.
- Manual zoom and automatic fit modes are saved per document. Use **Ctrl+mouse wheel** to zoom; ordinary scrolling moves through pages.
- Reader navigation contains thumbnails, available outlines, document search and annotations. Reading appearance contains paged/continuous reading, page themes and split views.
- Set the application theme in **Settings → Appearance**. The PDF page theme is a separate preference.

Folders load one level at a time, up to 1,000 entries per level. Add a subfolder directly for very large or deep collections. The tree does not follow symbolic links or junctions. If a file moves, open its new location; earlier notes remain in the workspace.

Drag a document tab outside to open a separate window, or choose **Read side by side** to compare two papers. Drag the divider to resize. **My folders** groups library documents without moving source files; deleting a group retains documents and notes. These groups are independent of authorized disk folders.

## Temporary translation

Select text or capture an area, choose **Translate**, select a language and start translation. The temporary source selection stays visible. Drag the panel by its header or edge; closing it creates no note or image file. Expand the connection name to select task parameters. Copying preserves Markdown. Save a note explicitly when needed.

## Evidence, screenshots and notes

A capture stays anchored to the document when you open Notes, resize panes or zoom. Escape or Cancel clears an unsaved selection. After saving, only the selected note shows its outline. Double-click the saved image area in the source to open its note.

Text selections become highlights or underlines. Page notes hold ideas without a text selection. Records can contain the page, source text or image, title, annotation, color, tags and conversation. Note search covers the current document's titles, annotations, tags and source text.

Click a screenshot preview to enlarge it; Escape closes it. System screenshots can be attached to the current document's conversation and stay with that document when switching tabs. Unsent questions survive tab switches during the current app session; put anything needed after exiting into a saved note.

Deleted annotations first enter Trash. Use **Tools → Annotation Trash** to restore them; permanent deletion is separate. Closing a tab does not move notes to Trash.

## Configure AI: an API or existing Codex CLI

Open **Settings → AI Connections**. You can save several connections. Set one as current for ordinary questions; OCR and background Memory extraction can use separate connections.

### API connections

1. Add a connection, select a provider or compatible service, and enter its name, address, model and API key.
2. Test text capability. Test image capability separately for screenshots or OCR: a text model may not support images.
3. Save, set it as current, select a note and ask a question.

Unsaved input remains while switching settings categories. Closing settings ends that editing session, so save changes you want to keep. Saved credentials show their configured status without displaying the full secret.

### Codex CLI

Knowex can call an independently installed **Codex CLI** and reuse its existing login. A separate API key is not required.

1. Make sure the CLI is already logged in. Add it from local tool discovery, or provide a directly executable program path.
2. Name the connection. Leave the model empty to use the CLI configuration, or specify an available model.
3. Test, save and set it as current. Ask a short question about selected text and confirm that the answer completes and saves.

Codex supports text, screenshot and video-frame questions, OCR, and Memory extraction. Test images separately in settings; leaving the model empty tests your CLI default. Older connections upgrade automatically without re-entry. Check the executable, login, model access and network if testing fails. Installing the Codex desktop app does not necessarily provide an independently runnable CLI.

Knowex preserves proxy environment variables present at launch. If none are set, it uses the enabled Windows manual HTTP/HTTPS proxy without changing system settings. PAC scripts are not inherited automatically; for those networks, launch Knowex from a terminal with explicit proxy environment variables. Keep your proxy service running.

### Ask, stop and save

Select a note and open Ask. **Ctrl+Enter** sends the question. Decide whether to include a screenshot. Requests can include selected text, annotations, the question and relevant conversation history. Enabled Memory injection may add recalled facts.

Use Cancel while generating. Saved questions and evidence remain; unfinished turns retain their status. Copy Markdown, excerpt an answer into the note or ask a follow-up. Verify claims and numbers against the original source.

## OCR with an existing API or Codex

Every AI task exposes connection, model and reasoning choices: chat, translation, summaries, tags, OCR, video questions, Skills and background Memory extraction. Connection names identify API or CLI. Memory's local fact summary does not call an AI model.

Codex task panels load the installed CLI's model catalog; in Settings use **Detect available models**. Select a model and its supported reasoning effort. Refreshing preserves your selection. If discovery fails, retry or choose **Enter a custom model**. Task choices do not rewrite saved connection defaults.

Open **Recognize image text (OCR)** in a screenshot note or video context. Select a saved image-capable API or Codex connection and start recognition. Only the selected image is submitted; this does not scan the whole document or change the current chat connection.

Review and edit the result before appending it to a note or using it as video question context. Appending preserves existing notes. You can cancel recognition. If no connection is available, configure and verify image support in AI settings. Codex is available for OCR; text-only Claude Code connections are excluded.

## Bilibili, YouTube and local video

Switch to **Video**. Open a Bilibili or YouTube link in the official player, or choose **Open local video**. Local files stay at their original location; playback depends on supported codecs.

1. Pause at the point you want to record and select the area of interest.
2. Capture the frame and check its timestamp. YouTube and local files support playback position reporting. **Enter the current seconds manually for Bilibili**; part links retain the selected part.
3. Optionally run OCR and correct its text, or attach the frame to a question using an image-capable AI connection.
4. Saved answers, timestamps and screenshots form video notes that can be reviewed and used to return to the source.

A captured frame keeps its capture timestamp when playback continues. Knowex does not provide real-time video translation. If an official player fails, check whether its source website plays on your network, then check the link or retry.

## Memory: what is stored and where it applies

Memory is off by default. Enable it in **Settings → Memory** to save useful preferences or evidence-backed facts. The header's **Memory** entry lets you search, correct, forget or delete records.

- **Profile Memory**: preferences across workspaces.
- **Workspace Memory**: knowledge and conventions for the current project.
- **Research Memory**: facts associated with documents, annotations and pages.

After switching workspaces, only profile records and records from the current workspace are eligible. Identical text from different documents retains separate evidence. Forgetting excludes a record from normal recall; permanent deletion is separate.

**Memory injection** and **background extraction** have independent switches. Enabling Memory does not send every note to a model. Injection adds related recalled records to questions. Background extraction sends saved content of selected source types to your chosen extraction connection, which can differ from chat.

Choose an available extraction connection, source types and running state. Pausing or disabling prevents subsequent automatic processing. Deleting the selected connection clears it and pauses extraction. Review extracted records: model output is not a guarantee of correctness.

Use **Backfill** for existing notes: preview, then start. Changing the workspace, connection or source settings requires a fresh preview. Edited sources and existing jobs are skipped. Pause, resume and cancel affect only this batch; reopening restores its state and saved facts remain. **Activity** shows attempt counts and allows failed jobs to be retried, while respecting global pause settings. Clearing activity does not delete Memory.

Memory records live in local Markdown; the index speeds up searches. Rebuilding the index does not regenerate facts. Check the workspace, switches and activity records if results look wrong. Do not delete the entire data folder to repair an index.

## Zotero and Exa

**Zotero:** start Zotero Desktop, permit local application communication and download the PDF attachment. Use **Open from Zotero** and select whether to import notes and annotations. Collection organization is retained where available. Knowex does not directly edit Zotero's database.

Export is a separate Zotero Web API operation, requiring a user ID and a key with write permission. Open the Zotero document, choose **File → Export Current Notes to Zotero** and confirm. There is no automatic writeback without that export action.

**Exa:** configure it separately in **Settings → Exa Search**, then use Search or **Tools → Exa Literature Search**. Searching and fetching readable full text are separate requests. Source snippets are not AI summaries; results are not automatically sent to chat. Copy results into notes to retain them: the research panel primarily holds results for the current session.

To search without an Exa key, choose **Search method → AI connection (API / local CLI)**. Select a connection, model and reasoning effort, then submit a research question. The AI plans English keywords; Crossref supplies actual publication records, DOI links and available abstracts. Publication year and result count filters are supported. This still requires a network; it does not fetch Exa webpage content or verify full-text claims.

## Local data and backups

Annotations do not modify source PDFs. In the workspace, `notes/` contains Markdown, `assets/` contains evidence images, `memory/workspace.md` holds workspace Memory and `.knowex/` holds indexes and metadata. Research Memory is associated with document notes. Profile Memory is stored separately in the app's local configuration directory.

Use **Tools → Local File Paths** to inspect saved records. Back up the entire workspace and original documents/videos. Moving computers also requires handling profile Memory and connection settings separately, and checking source paths and local logins again.

Knowex maintains generated Markdown sections. Add your prose outside them and leave synchronization markers intact. Temporary video note synchronization failures are reported; saved answers and images remain, and reopening retries synchronization.

Local reading does not need a network. AI/OCR, Exa and Zotero Web API contact their services; enabled background Memory extraction also calls its selected connection automatically. Opening a document does not upload the entire PDF to AI.

## Research Skills and task parameters

Document chat, AI tags, video chat, OCR and Skills provide model and reasoning controls beside the task. These choices leave saved connection defaults intact. Save defaults in AI Connections; configure Memory extraction separately.

Open **Tools → Research Skills** for literature search, translation, deep reading, citation checks, synthesis, writing or manuscript review. Choose a workspace and AI connection, then supply your task and evidence. Review the editable answer and save it as a note; reopen it under Saved notes. Markdown files under `notes/skills/` include source and model receipts.

Crossref search is a separate action that sends only your query and returns up to 12 DOI metadata records with a timestamp. A metadata record does not verify full text or scientific claims. Attach or remove the retrieved evidence explicitly.

**Settings → Skills** supports local folders, ZIPs and public GitHub skill-folder URLs. Review source, license and dependencies before installation. Installed user packages remain in the profile's `skills/library.json` across app upgrades. Bundled packages can be disabled; duplicate names cannot overwrite them. GitHub imports pin a commit and never update silently. Download private repositories with your own Git/SSH first, then import their folders.

Knowex runs instruction documents. Packages requiring scripts or unsupported tools need adaptation. Codex Skills require a version supporting isolated invocation flags; login is reused but custom user tool/model routing config is excluded for this invocation. Select an available model explicitly. A local CLI can still use an online model. Closing an active task stops it; save results before restarting the app.

## Troubleshooting

| Problem | Check first |
| --- | --- |
| A file will not open | Its location, permissions, completeness or encryption. Retry after repairing it. |
| PPT/PPTX will not open | LibreOffice availability. Conversion preserves static pages, not animations. |
| Text works but images fail | Test image capability separately; the model, API and connection must support it. |
| Codex does not respond or reports a login error | Its independent executable, login, model and network. Test a short request again. |
| OCR has no available connection | Configure an image-capable API or Codex and test image support. |
| GitHub Skill import is rate limited | Retry later, or download a ZIP and import it under Settings → Skills. |
| Memory is absent from an answer | Memory and injection switches, current workspace and query relevance. |
| Notes seem missing | The workspace, tab and selected annotation, then Trash. |
| Pages remain white in dark mode | App and PDF themes are separate. Change the page theme in Reading appearance. |

Reopen this guide or Getting Started from Help at any time.
