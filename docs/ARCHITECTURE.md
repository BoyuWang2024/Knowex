# Knowex architecture

This file is the implementation contract for Knowex. The reader remains the product center; files, annotations, Zotero data, Markdown, and optional AI are supporting capabilities around the reading session.

## Dependency direction

```text
renderer feature UI
    -> renderer application hooks
    -> typed window.knowex API
    -> context-isolated preload bridge
    -> domain-specific IPC handlers
    -> main-process services and adapters
    -> local files / Zotero APIs / LibreOffice / model endpoint

shared domain entities + IPC contracts
    -> may be imported by every layer
    -> must not import React, Electron, or Node APIs
```

Dependencies only point downward. A reader component cannot call the file system, and a storage service cannot import UI code.

## Source layout

```text
src/
  main/
    app-services.ts       dependency composition; no IPC registration
    ai/                   model-provider adapter
    assets/               annotation application service and PNG asset store
    document/             PDF import and presentation conversion
    ipc/                  one handler registrar per domain
    menu/                 native menu and renderer commands
    notes/                Markdown projection
    shortcuts/            global accelerator lifecycle
    storage/              configuration, atomic repository, and lifecycle maintenance
    zotero/               local transport, field mapping, import, and Web API export
  preload/                narrow context-isolated bridge
  renderer/src/
    app/                   root composition and application hooks
    components/            reusable layout components
    features/
      annotations/         annotation list and editor
      capture/             region selection
      chat/                annotation-grounded conversations
      library/             local and Zotero document entry points
      onboarding/          first-run guide
      reader/              PDF rendering, viewport, navigation, search, and tools
      settings/            settings forms
      workspace/           local path inspection
    i18n/                  typed dictionaries and language state
    styles/                base, shell, reader, annotation, and dialog styles
  shared/
    contracts/             channel names, validation schemas, public API
    domain/                document, annotation, workspace, settings, menu, Zotero entities
```

`models.ts` is a compatibility barrel, not a place for new entities. Add a field to its owning domain file. `register-handlers.ts` and `global.css` are also composition files only; new behavior and rules belong in their domain modules.

## Ownership rules

- `App.tsx` composes the screen. Document commands live in `useDocumentSession`; Zotero dialog state lives in `useZoteroIntegration`; notices live in `useNotice`.
- `PdfReader.tsx` coordinates reader modules. Scaling and visible-page tracking live in `useReaderViewport`; toolbar UI lives in `ReaderToolbar`; page rendering lives in `PdfPageView`.
- Trackpad zoom changes a lightweight visual scale during the gesture. The committed PDF scale changes once after the input settles; `PdfPageView` renders into staging canvas/text layers before replacing the visible result.
- Main-process objects are created once by `createAppServices`. IPC registrars validate inputs and delegate; they do not implement storage or conversion algorithms.
- `ZoteroLocalClient` owns HTTP details, `zotero-mappers` owns pure data conversion, and `ZoteroLocalApi` owns the import use case.
- Zotero sync defaults and per-item overrides belong to `ConfigStore`; collection-tree projection remains a pure renderer mapping over Local API metadata.
- Annotation chat is shared by screenshot and text annotations and therefore belongs to `features/chat`, not inside a specific editor implementation.

## Change rules

1. Renderer code never reads the file system, calls Zotero directly, starts LibreOffice, or handles a raw API key outside the settings form.
2. Every privileged operation has a named channel, a Zod-validated input, a preload method, and a focused main-process handler.
3. Coordinates remain normalized to the rendered page. Zoom and canvas resolution must not change an annotation anchor.
4. Existing workspace JSON and Markdown formats remain readable. Data-contract changes require a versioned migration.
5. Workspace writes use relative paths and atomic replacement for an existing index or note.
6. Zotero Local API access is GET-only. Web API writes require encrypted credentials and an explicit user action.
7. A module should have one reason to change. When a component starts owning unrelated state, extract a feature component or application hook before adding another path.
8. Prefer pure mapping and validation functions. Add focused tests around external formats and persisted data.
9. Temporary capture files are staging data only. The workspace index owns Trash metadata; screenshot assets remain at their portable path until restoration expires or permanent deletion is confirmed.

## Workspace contract

```text
Workspace/
  assets/regions/YYYY-MM-DD/<asset-id>.png
  notes/<document-id>.md
  notes/Zotero/<collection path>/<document-id>.md
  .knowex/index.json
  .knowex/tmp/
  .knowex/imports/*.pdf
```

The JSON index is a rebuildable local index and contains the 30-day annotation Trash. Markdown and PNG files are the portable record. Highlights and underlines retain selected text and normalized rectangles; positioned notes retain a normalized point. Capture bytes are staged atomically through `.knowex/tmp` and can be cleared on exit. Knowex does not modify the source PDF.

## Product boundary

Included: paged and continuous reading, navigation and fuzzy search, themes, read-aloud, split view, static presentation conversion, screenshots, highlights, underlines, page notes, annotation-grounded chat, Markdown projection, Zotero metadata and annotation import, and confirmed Zotero child-note export.

Excluded: OCR, whole-document upload, RAG or vector indexing, direct Zotero database writes, mutation of embedded PDF annotations, cloud accounts, collaboration, and a second literature-management database.
