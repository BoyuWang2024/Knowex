# Knowex AI connections

AI is optional. "Configured" only means Knowex has enough local settings to try a request; it does not prove the provider account, model, endpoint, or image capability works.

## Status meanings

- Configured: the connection has a saved encrypted key or a local executable path.
- Text test passed: the selected endpoint and model answered a short synthetic text request.
- Image test passed: the selected model separately answered Knowex's built-in non-private black-dot PNG test.
- Model discovery: reads the model list only. It no longer runs background text probes against candidate models.
- Tests and model discovery may create a small provider API request, but tests do not save the connection automatically.
- If the provider, transport, auth scheme, request origin, or model-list origin changes, Knowex requires the API key to be entered again.

## Data sent to providers

Text annotation requests may send the selected text, annotation note, page number, current question, and current annotation chat history.

Screenshot annotation requests additionally send the current screenshot and PNG images the user explicitly attached.

Video Ask requests may send the active Bilibili, YouTube, or local-video identifier, its source information, title, timestamp, transcript window, user-provided OCR text, current question, Video chat history, and an explicitly captured PNG frame when image evidence is included. Video Ask uses the same active AI connection, credential store, cancellation path, request budget, image capability check, and optional Memory context boundary as annotation chat. Captured frames can use Codex CLI or an image-capable API.

If Memory and AI injection are both enabled, AI requests may also include a bounded, recalled Memory context section with fact labels. Memory context is treated as untrusted user-controllable context and is separated from annotation evidence in the provider prompt.

Manual annotation-to-Memory capture writes to local Markdown through `memory:remember`; it does not call an AI provider.

Background Memory extraction is disabled by default. When explicitly enabled with a configured extraction connection, it sends bounded persisted annotation, saved conversation, or Zotero-import text to the selected AI connection for strict JSON candidate extraction. The extraction queue stores only locators and hashes, not source text or provider responses.

Knowex does not automatically send the whole PDF, other workspace files, the Zotero database, raw config files, or API keys to the renderer.

## Custom endpoints and relays

Custom and relay endpoints receive the API key, annotation text, screenshots, current question, chat history, and optional Memory context or extraction source text when the corresponding Memory features are enabled. Official provider presets are limited to their official API origins; third-party relays must be configured as Custom connections so this risk is explicit.

Remote custom endpoints must use HTTPS and may not target localhost, private networks, link-local, multicast, unspecified, or cloud metadata addresses. Local OpenAI-compatible services must use the explicit localhost HTTP compatible-service path.

## CLI connections

Codex model discovery uses metadata-only `initialize` / `model/list` RPC on the installed app-server, with bounded pagination, timeout and owned process cleanup. It never starts a thread/turn or writes user config. The response supplies model IDs, image declarations and supported effort options; unknown or unavailable catalogs retain manual entry. See the [official model catalog protocol](https://learn.chatgpt.com/docs/app-server#list-models-modellist).

All AI task surfaces reuse the connection/model controls. Literature search has a separate provider-neutral route: `ResearchService` uses `AIService.askTask` for keyword planning, then reuses `LiteratureSearch` for fixed-origin Crossref metadata. Exa remains a distinct API for web search and content retrieval. Cancellation covers both AI planning and metadata download; model-generated URLs are rejected as search queries.

Knowex only accepts direct `.exe` paths for local CLI tools on Windows. `.cmd`, `.bat`, and `.ps1` launchers are rejected because they require a shell boundary.

Codex CLI and Claude Code CLI manage their own login state. Knowex does not read, copy, parse, or store CLI tokens. Codex supports explicit PNG attachments through its native `exec --image` interface; the selected model must support images. Claude Code remains text-only. Text and image tests are separate; the Codex image test can use the CLI's default model.

Pre-0.7.2 Codex connections were hard-coded as text-only, which blocked screenshot questions despite a successful text test. A one-time additive migration enables image input without replacing saved paths, model choices, credentials, or other settings. Request-owned PNG files are bounded by the shared image budget and removed after completion, cancellation, or failure. The experimental app-server route falls back to the verified exec path for images. See the [official CLI reference](https://learn.chatgpt.com/docs/cli/reference).
