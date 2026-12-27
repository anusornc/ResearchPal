# ResearchPal

Read a PDF, drag across a line, and see an explanation beside the paper. ResearchPal is a local, single-user application written in TypeScript with React, PDF.js and a Node.js server. It works with your own provider key.

![ResearchPal showing a yellow highlight in an example paper and its explanation](docs/reader.png)

## Start locally

Use Node.js 22.13 or newer and npm. Node.js 24 LTS is a good choice.

```sh
npm ci
npm run dev
```

Open [ResearchPal on this computer](http://127.0.0.1:5173/). For a production build, run `npm run build` followed by `npm start` instead. Both modes use the same loopback address. Run one at a time. To change the port, use a command such as `PORT=5180 npm run dev`.

The Node server handles the explanation route and serves PDF.js resources. Opening the HTML file or hosting only the built frontend will omit these services.

## Read your first paper

1. Try the sample. Its three marked passages and explanations are prewritten examples labeled **Sample**. You can read, highlight, search and export without a key.
2. Open **AI settings**. Choose a provider, paste its API key, confirm the model ID and select an explanation language. English, Thai and the language of the passage are available. Save settings.
3. Click **Open PDF** or drop a local file onto the reader. The highlighter starts active. Choose a color and drag across the passage you want to understand.
4. With **Auto-explain** on, each new highlight triggers a request. Use the arrow tool to select text for copying without creating a highlight. Turn off **Auto-explain** to send a passage only when you click **Explain highlight**.
5. Click a mark or select it under **Highlights** to revisit it. Use the three-dot menu to recolor, copy or remove it. **Export highlights** saves a Markdown file with page numbers, passages, explanations and follow-ups.

Already highlighted something without a key? Select that highlight, choose **Set up AI** and then **Save & explain**. Previously saved passages stay local until you explicitly request an explanation for them.

On narrow screens, use the top-right panel icon to open the assistant. Tap the marker to see color choices and **Select only**. On desktop, use **Ctrl+F** or **Command+F** to find text in the whole paper. Press **Escape** to close search or leave focus mode.

## Choose an AI provider

[View the settings screen](docs/ai-settings.png). Model availability and charges depend on your provider account. Model IDs are editable. The four endpoints are fixed on the server.

| Provider | Initial model ID | API key | Request format |
| --- | --- | --- | --- |
| OpenAI | `gpt-5.4-mini` | [Platform](https://platform.openai.com/api-keys) | [Responses](https://developers.openai.com/api/docs/guides/text) |
| Anthropic | `claude-haiku-5-5` | [Console](https://console.anthropic.com/settings/keys) | [Messages](https://platform.claude.com/docs/en/build-with-claude/working-with-messages) |
| Google Gemini | `gemini-3.1-flash-lite` | [AI Studio](https://aistudio.google.com/apikey) | [OpenAI-compatible chat](https://ai.google.dev/gemini-api/docs/openai) |
| OpenRouter | `openai/gpt-5-mini` | [Dashboard](https://openrouter.ai/settings/keys) | [Chat completions](https://openrouter.ai/docs/api/reference/overview) |

**Save settings** keeps the key in the current tab. It does not perform a paid validation call. If the first request is rejected, check your key, the model ID, account access and quota, then retry the saved highlight.

## Privacy and scope

- The browser renders the PDF locally. The app does not upload PDF bytes, the filename, other pages or your whole notebook. A request includes the selected text, the optional current question, model and language preferences. Each question uses the selected passage independently.
- The key travels through the local server in a request header and is forwarded over HTTPS to the chosen provider. It is never written by the app to the notes, browser storage, project files or server logs. **Forget key**, closing the tab or reloading clears it. Switch providers to enter a different key.
- The provider can process submitted text according to its own policy. For confidential work, check permission to share excerpts. Use manual mode or leave the key unset if you need to read offline.
- The browser saves excerpts, replies and display preferences in local storage, unencrypted. Reopen the same file in the same browser at the same local address to recover notes. The lookup uses a SHA-256 digest of file contents. Changes to the PDF produce a different identifier. Export notes before clearing site data, changing ports or moving computers.
- Highlights are overlays. The original file stays unchanged. The app supports unlocked PDFs up to 120 MB with selectable text. Image-only pages require OCR first. Select up to 6,000 characters on a single page. Unusual text order, equations and multi-column layouts can affect extraction. Check the quoted passage against the original.
- An explanation is a reading aid. Verify it against the source. The app has no access to unselected context or cited papers.
- Keep the server bound to loopback. This build is for one person on a trusted computer. Public hosting would require a separate authentication, transport and credential design.

## Develop and verify

[How this project uses ECC](docs/ECC.md) covers the development workflow and the differences between the coding assistant and the reading assistant.

| Path | Responsibility |
| --- | --- |
| `src/reader/` | PDF.js loading, visible-page rendering, search, selection geometry, saved highlights and explanations |
| `src/components/` | Reader header, assistant, language selection and key entry |
| `src/shared/contracts.ts` | Shared TypeScript request types, validation, providers and model defaults |
| `server/api.ts` | Origin checks, bounded JSON input, authorization and safe API errors |
| `server/providers.ts` | Explanation instructions, provider adapters, timeout and plain-text response parsing |
| `scripts/sample.ts` | Reproducible four-page sample PDF and removable annotations |
| `tests/` | Vitest, loopback HTTP tests and Playwright browser journeys |

```sh
npx playwright install chromium --only-shell
npm run check
```

The check runs unit and HTTP tests with coverage, TypeScript checking, the production build and browser tests. Playwright uses isolated local ports 4187 and 4188. A test-only preload replaces outbound provider calls. Tests use synthetic keys and never need provider credits. Unit coverage thresholds apply to the API, adapters, shared contracts, annotation logic and persistence. Browser flows are verified separately.

Use `npm run sample` to regenerate the sample. It is an original teaching brief based on [Cepeda et al. (2006)](https://pubmed.ncbi.nlm.nih.gov/16719566/) and [Cepeda et al. (2008)](https://pubmed.ncbi.nlm.nih.gov/19076480/). The graph is illustrative. Its plotted values are hypothetical.

See [third-party notices](docs/THIRD_PARTY.md) for bundled software and font licenses.
