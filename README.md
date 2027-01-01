# ResearchPal

Read a PDF at your own pace or follow a guided review. Highlight a passage to see an explanation beside the paper, save your own thoughts and bookmark key pages. ResearchPal runs locally on [iPad and Android tablets](#run-on-ipad-and-android-tablets), [macOS](#run-on-macos) and [in a browser](#start-locally-in-a-browser). All versions share a TypeScript reader built with React and PDF.js. Reading guides, notebooks, read-aloud playback and local text recognition (OCR) work without an API key. AI Guide and AI explanations use your own provider key.

[Free use and commercial licensing](#license-and-commercial-use)

![ResearchPal showing a yellow highlight in an example paper and its explanation](docs/reader.png)

## Run on iPad and Android tablets

The Capacitor apps bundle the reader, PDF assets and Thai and English OCR models. After installation, you can read offline without running a computer or a server.

![ResearchPal on an Android tablet with the sample paper and explanation side by side](docs/android-tablet.png)

- Tap **Open PDF** to choose a document with the system file picker. Pinch to zoom. With the highlighter active, drag a supported stylus across selectable text to highlight it. Pen input selects text and does not create freehand drawings.
- Choose **Library → Keep PDF in this app** to reopen a local copy offline. Otherwise, you may need to choose the original PDF again. Read aloud requires an installed on-device voice for the selected language.
- Each installation has a separate library. To move notes, export a JSON backup, open the same original PDF on the other device and select **Import backup**. Back up your work before uninstalling or clearing app data.
- Exports open the system share sheet. Choose a destination you trust. The app removes temporary export files from its cache on the next cold start.

### Build for Android

Use Node.js 22.13 or newer, npm, JDK 21 and the Android SDK with platform 36 and platform tools. Set `ANDROID_HOME` and `JAVA_HOME` if your tools are outside the standard locations. Connect a tablet with USB debugging enabled or start a tablet emulator. The project targets Android API 36 and requires API 24 or later with Android System WebView 124 or newer.

```sh
npm ci
npm run android:build
adb install -r output/ResearchPal-debug.apk
```

The APK uses a local debug signature for testing. Keep the same signing key for upgrades. For development in Android Studio, run `npm run tablet:sync` and open the `android/` directory.

### Build for iPad

Use a Mac with full Xcode, Swift 6 and the iOS SDK. Choose an iPad simulator or a physical iPad running iPadOS 18 or later.

```sh
npm ci
npm run ios:build
```

This builds `output/ResearchPal-iPad-Simulator.zip` for local simulator testing. Unzip the archive and drag `App.app` onto a running iPad simulator. The build uses Swift Package Manager and requires no signing team.

To run from Xcode, use `npm run ios:open`. Select the **App** scheme, choose the iPad destination and press **Run**. For a physical iPad, select your development team under **Signing & Capabilities** and use a bundle identifier registered to your team.

The Android and iPad build commands run `npm run tablet:sync`. Repeat the sync after changing the TypeScript reader or plugins before building directly in either IDE. On macOS, `npm run tablet:webkit` validates the generated Swift package manifest and checks the synced reader, sample PDF, Thai OCR and search in an isolated Mac WebKit window using the iPad URL scheme. Test the native file picker, share sheet, pen and speech on the intended device.

## Run on macOS

Double-click **ResearchPal.app** in `output/`, or copy the entire app to Applications. It runs on macOS 26 or later. The app includes its own Node runtime, PDF assets and OCR models. You can read offline without starting a server yourself.

Choose **File → Open PDF…** (⌘O), drop a PDF in the reader, or use **Open With → ResearchPal** in Finder. Open one paper at a time. First launch waits for your decision on the terms before opening a document. With a paper open, press ⌘L for Library, ⌘F for Find in PDF or ⌘, for AI Settings. Exports use the macOS Save panel. Closing the reader window quits the app and its local server.

The Swift AppKit window hosts the TypeScript reader in WKWebView. References to “this browser” in the reader mean the app’s private WebKit storage, separate from Safari and the web version. To transfer notes, export a JSON backup in the old reader, open the original PDF in the app and choose **Import backup**. When you open a PDF, ResearchPal saves a local macOS file bookmark. Select its title or **Resume** in **Library** to reopen the original at the saved page. A bookmark can follow a renamed or moved file. To keep a separate copy, use **Library → Keep PDF in this browser**.

For older **Notes only** entries, choose [**Library → Link PDFs**](docs/link-pdfs.png) and select one or more original PDFs together. ResearchPal matches the contents against existing notebooks, even when filenames have changed. It skips unmatched files. You can also open a single **Notes only** entry and locate its PDF once.

The app uses a stable loopback origin on port 49181 to preserve the library across launches. If that port is busy, close the other instance or free the port. The app waits for its own bundled server to bind before loading the reader. PDF files go directly to WebKit through the file picker. The provider route handles explicit explanations, AI Guide skimming requests and manual highlights when Auto-explain is enabled.

### Build the Mac app

Use macOS 26, Apple Command Line Tools with Swift 6 and the macOS 26 SDK, and Node.js 22.13 or newer with npm. Quit any running copy before rebuilding.

```sh
npm ci
npm run macos:build
npm run macos:open
```

The build downloads the official Node.js 24.24.0 archive for the build architecture to `tmp/`, verifies its SHA-256 checksum and bundles the executable and license. For an offline build after installing dependencies, keep the cached archive or set `RESEARCHPAL_NODE_ROOT` to a standalone Node distribution containing `bin/node` and `LICENSE`. A Homebrew binary linked against external libraries cannot serve as the bundled runtime.

Run `npm run macos:smoke` in a GUI session to build and test a temporary copy on port 49182 with nonpersistent WebKit storage. It exercises consent, the sample text layer, muted native speech and word tracking, AI Guide setup and skimming with a simulated provider, the Library and Find in PDF menu commands, Finder’s document handler, bilingual OCR and a byte-for-byte PDF export. It also checks that a renamed paper reopens after a reload, that forgetting a link preserves the original, and that reconnecting entries skips unrelated files and rejects changed revisions. It supplies the test destination directly and leaves the standard Save panel for manual testing. It then builds the normal app without test code. Run `npm run check` for the full TypeScript and browser suite.

The build is ad-hoc signed for local use. Public distribution requires separate Developer ID signing and notarization. The native sources are in `macos/` and the build script is `scripts/macos.ts`.

## Start locally in a browser

Use Node.js 22.13 or newer and npm. Node.js 24 LTS is a good choice.

```sh
npm ci
npm run build
npm start
```

Open [ResearchPal on this computer](http://127.0.0.1:5173/). For future reading sessions, run `npm start` again. Rebuild after updating the code. For development, use `npm run dev`, which can reload open tabs when source files change. Both modes use the same loopback address. Run one at a time. To change the port, use a command such as `PORT=5180 npm start`.

The Node server handles the explanation route and serves PDF.js resources. Opening the HTML file or hosting only the built frontend will omit these services.

## Before you start

Review the terms in [English](docs/first-use.png) or [ไทย](docs/first-use-th.png). Read the **Terms of Use**, **Privacy Policy** and **Software license** before deciding. If you agree, check the box and choose **Accept and continue**. **Decline** leaves the reader closed without opening a paper. You can review the terms again at any time.

ResearchPal remembers the terms version, license version, language and time of acceptance in this browser only. It asks again when the terms or license version changes, when you clear site data or when the browser cannot save your choice. This local record is editable and is not a signed receipt. To review the terms, see the acceptance date or download the original license and third-party notices, choose **Terms & privacy** in the document menu beside the filename.

## Read your first paper

1. Try the sample. Its three marked passages and explanations are prewritten examples labeled **Sample**. You can read, highlight, search and export without a key.
2. For optional AI explanations, open **AI settings**. Choose a provider, paste its API key, confirm the model ID and select English, Thai or the language of the passage. Review what goes to your provider, check the sharing permission and choose **Save settings**.
3. Click **Open PDF** or drop a local file onto the reader. The highlighter starts active. Choose a color and drag across the passage you want to understand.
4. Choose **Explain highlight** to send a passage. **Auto-explain** starts off. If you turn it on, each passage you highlight by hand triggers a request. Use the arrow tool to select text for copying without creating a highlight.
5. Choose **Add note** under a passage to write your own interpretation. It saves as you type and stays separate from the AI reply. Click a mark or search **Highlights** for text in a passage, note, explanation or follow-up. The three-dot menu lets you recolor, copy or remove the highlight.

Already highlighted something without a key? Select that highlight, choose **Set up AI** and then **Save & explain**. Previously saved passages stay local until you explicitly request an explanation for them.

On narrow screens, use the top-right panel icon to open the assistant. Tap the marker to see color choices and **Select only**. Press **Escape** to leave focus mode.

### Find text in the open PDF

Choose **Find** (the magnifying glass in the reader toolbar), or press **⌘F** on Mac or **Ctrl+F** on a keyboard. Type a word or phrase to see matching passages and page numbers. Tap a result to jump to it. The current match is orange and the other matches are yellow. Choose **Results** to reopen the list. **Enter** moves forward and **Shift+Enter** moves back.

Search runs on this device without AI. It includes text you have already recognized with OCR. For an image-only scan, use **Recognize text** first. The list shows up to 1,000 matches. Close search with **×** or **Escape** to remove the temporary marks. Searching does not create highlights or notes.

## Skim a paper with AI Guide

![AI Guide showing the research goal, method and results alongside the sample paper](docs/ai-guide.png)

1. Choose **AI Guide**. If you have no key in this session, **AI settings** opens first. Choose a provider, enter your API key, check the model and explanation language, and approve sharing. **Save & continue** opens the page picker without sending text. You can leave **Auto-explain** off.
2. Choose **Entire paper**, **Current page** or a **Page range**. The reader counts the characters and requests on your device. For a scan, use **Run OCR** first, check the recognized text and reopen AI Guide.
3. Check the provider, model and request count. **Start skimming** sends all extracted text and page numbers from those pages, including any recognized text. The PDF file, page images, filename and notebook stay local. Provider charges may apply.
4. AI picks and explains key sentences. The reader highlights the original text in yellow for **Goal**, blue for **Method** and green for **Result**. While the guide is visible, your saved highlights appear as underlines. Click a mark or a card to see the explanation. Use the arrows or **J** / **K** for the next or previous highlight. Choose **View in PDF** to return to the page on a narrow screen.
5. Filter categories, adjust the number of highlights and opacity, or hide the marks. These controls make no new requests. **Listen to explanation** uses a local voice. **Save highlight** keeps that quote and explanation in your notebook. Skimming results otherwise last only for the current paper and session. Changing AI settings or OCR text can clear them.
6. For a long paper, **Stop skimming** keeps completed parts. **Resume skimming** or **Try again** starts at the unfinished part. An in-flight request may still be processed or billed. Use **Choose pages** to start a fresh run.

The AI sees one part of a long paper at a time. It can miss context or misinterpret results. Check the highlighted text, especially in scans, tables and multi-column layouts.

## Listen to a paper for free

Open [**Read aloud**](docs/read-aloud.png) with the speaker icon in the PDF toolbar. Choose **From page** to continue through the paper or **This page only** to stop before the next page, then press **Play**. Pause, skip forward or replay the previous passage. Choose a speed from 0.5× to 2×. The temporary line marker follows the voice without creating a highlight.

- **Listen to a selection.** Choose **Select only**, select a passage on a page and open **Read aloud**. Choose **Selection** if the player is already open. This leaves the notebook unchanged and makes no AI request.
- **Review a highlight.** Select an existing highlight and choose **Highlight** or its saved **Explanation** in the player. Creating a new highlight can still trigger Auto-explain if you configured a provider.
- **Practice one line.** Start the **Line by line** guide, choose a line and open the player. Use **Current line** to repeat it, or **From page** to have the guide follow continuous playback.
- **Read a scan.** Choose **Recognize text** and run OCR first. For a scanned paper, **All scanned pages** prepares multiple pages. If playback reaches a page without readable text, recognize it or move to another page and press **Play** again.

**Auto · EN / TH** chooses a local English or Thai voice for each passage. Select a specific installed voice for other languages or to override the choice. Your browser remembers the voice and speed. Switching papers stops speech. Reopening a paper restores the usual reading position and waits for you to press **Play**.

The macOS app uses native Apple speech. The player highlights the current word as the PDF follows the spoken line. Continuous playback skips page numbers and repeated headers and footers near the page margins. Choose **This page only** to include them. **Auto** prioritizes installed Premium and Enhanced voices. Use **Preview voice** beside the speed control to try a voice before reading. The browser version offers voices [identified as local](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService). There is no speech subscription, API key, character allowance or usage charge. Availability and pronunciation depend on your browser and device. On a Mac, [add voices](https://support.apple.com/guide/mac-help/change-the-voice-your-mac-uses-to-speak-text-mchlp2290/mac) in **System Settings → Accessibility → Read & Speak**. Download any missing voice while online, then reopen the player. Check the PDF for equations, tables and complex layouts where reading order can be inaccurate.

## Highlight text in scans and images

[Open the scanned practice paper](http://127.0.0.1:5173/?sample=scan) with the local server running, or choose **Open scanned sample** from the document menu. Both pages contain only images. Try recognizing the first page, then highlighting the English abstract or the Thai passage below it.

1. Select **Recognize text** when the reader detects a page without selectable text. If a picture sits beside ordinary text, open **OCR** on the toolbar or **Recognize text (OCR)** in the document menu next to the filename.
2. Choose **This page** to keep existing PDF text and add text from images. For a figure, table or small passage, choose **Select an area → Draw area** and drag a box around the text. Release to recognize the area, or press **Escape** to cancel. **All scanned pages** skips pages that already have selectable or recognized text.
3. For a page or a batch, click **Start OCR**. You can keep reading while it runs. **Stop OCR** keeps pages that finished.
4. Use [**Review text**](docs/ocr-review.png) to compare a line with its original image and fix errors. Save changes before quoting. Edits apply to future selections. Existing highlights keep their original wording.
5. Drag over the passage to highlight it. Find, section shortcuts, **Line by line** and **Auto-explain** work with recognized text. Quotes from the scan are labeled **OCR** in exports.

![OpenThai OCR with controls for one page, a selected area or all scanned pages](docs/ocr.png)

**Where the text goes.** This optional Pro tool runs [OpenThai 2.2 OCR Text](https://openthai.ai/en/openthai2p2-ocr) in a browser worker using the bundled models and WebAssembly. It requires no account, subscription, API key or GPU. Recognition keeps images and text on this device. If you use AI explanations or AI Guide, the usual provider settings apply to recognized text you choose to share.

**When you return.** Recognized text lasts until you close the paper unless you check **Remember recognized text in this browser**. You can also save or forget one page’s text in **Review text**. Reopening the same file restores saved text and corrections. **OCR options → Clear OCR** removes all recognized text and corrections for that paper while keeping the PDF, highlights, explanations and bookmarks. The full OCR text is excluded from notebook backups. The annotated PDF adds comments and bookmarks and leaves the original page images intact.

**Check the scan.** Clear, upright, printed Thai and English work best. Small print, handwriting, tilted pages, equations and complex tables can be misread or skipped. Drag a tighter box around small text and compare names, numbers and citations with the image.

## Choose a reading guide

Open **Reading guide** (the compass icon). Choose a goal and how much time you have. ResearchPal suggests a starting point and explains why. Pick any guide and press **Start guide**, or choose **Read freely**. The time estimates are for planning. There is no timer or required answer.

![Six reading guides with Methods audit suggested for evaluating evidence in 30 minutes or more](docs/reading-guides.png)

| Guide | Use it when you want to… | What to do |
| --- | --- | --- |
| Quick screen | Decide whether to read a paper in depth | Spend a minute on the question, two on the claim and two on a result. Mark **Keep**, **Revisit** or **Set aside** and record a reason. |
| Three-pass read | Understand the whole argument | Map the contribution, check the evidence and reconstruct the reasoning from memory. Stop after any pass. |
| Figures first | Evaluate a visual result | Read the axes and caption, check uncertainty and compare your interpretation with the authors’ claim. |
| Methods audit | Decide how much to trust a result | Trace one claim through study design, measurement, results and limitations. |
| Literature review | Prepare a paper for comparison or citation | Record the research gap, context, page-linked evidence and a connection to another source. |
| Line by line | Slow down for difficult text | Click a line, then move the temporary marker forward with **J** or back with **K**. The arrows work on touchscreens. |

**Try a five-minute read.** On the sample, choose **Quick screen**. Jump to **Abstract · p. 1**, write the question in your own words and attach a highlighted passage. Press **Next step** and jump to **Conclusion · p. 4**. Compare that claim with the illustration on page 1. Decide whether the paper belongs in your review. Use **Finish guide** to review your answers and **Export reading notes** to save them as Markdown.

![A reading prompt, a private reflection and linked evidence next to the PDF](docs/guide-step.png)

- Section shortcuts use common English and Thai headings detected in your browser. Use **Search the paper** or navigate manually if a heading is missing. Check the target page, especially for unusual layouts or tables of contents.
- Choose **Attach to this step** under a selected passage or pick a saved highlight in the guide. Click attached evidence to return to the source. Unlinking it keeps the original highlight. On a phone, tap the current step above the PDF to reopen the guide.
- Switch guides or press the pause icon to keep reading freely. Each guide remembers its own step, reflections and linked evidence for that PDF. The **Library** search also finds screening decisions and reflections.
- In **Line by line**, moving the marker never creates a saved highlight or calls AI. **Highlight line** and dragging to highlight use the usual **Auto-explain** setting. On a phone, the current line also appears in [a larger reading strip](docs/line-phone.png). The guide saves the page and line number. Choose **Recognize text** for scanned pages. Reading order can vary for columns, tables and equations.
- Recommendations, heading detection and reflection prompts run locally. Your own answers and screening decisions stay out of AI requests.

The three-pass guide adapts S. Keshav’s [How to Read a Paper](https://svr-sk818-web.cl.cam.ac.uk/keshav/papers/07/paper-reading.pdf). The goal and evidence prompts also draw on [Ten simple rules for reading a scientific paper](https://journals.plos.org/ploscompbiol/article?id=10.1371/journal.pcbi.1008032). The prompts and time estimates are specific to ResearchPal.

## Come back to a paper

- Click the bookmark icon in the reader toolbar or press **B** to save the current page. Open **Bookmarks** to jump to a page, give it a label or remove it. Bookmarked pages are marked in the thumbnail strip.
- Open [**Library**](docs/library.png) and select a paper by its name, page details or progress bar. ResearchPal reopens the last paper at startup and checks the file contents before restoring your notebook.
- [**Linked PDF**](docs/linked-paper.png) opens the original on your device. The Mac app bookmarks files selected through Open PDF, Finder and file drops. In browsers with [file picker support](https://developer.mozilla.org/en-US/docs/Web/API/Window/showOpenFilePicker), **Open PDF** remembers a read-only link. Dropping a file works too when the browser supplies a link. For older **Notes only** entries, choose the original once to make this connection.
- If the browser needs permission again, select [**Resume**](docs/permission.png) and allow read access. Choose [**Allow on every visit**](https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api) if offered and you want to skip future prompts. **Choose PDF instead** lets you select the file yourself.
- Search the Library for paper names, passages, personal notes, answers, questions and bookmark labels. The two practice papers stay separate.
- **This session** indicates a file that the reader can reopen while it stays open. On devices without lasting file links, choose **Keep PDF** to make the paper available after a restart.
- If the original is unavailable or has changed, selecting the paper asks you to locate it. At startup [**Continue reading**](docs/resume.png) shows your saved page and a **Choose PDF** button. A renamed matching original repairs the link. To read a different revision, choose **Open another PDF** to start a separate notebook.
- **PDF saved** opens a separate browser copy even if the original moves or the browser cannot remember links. To save one, check **Keep PDF in this browser as a separate copy** when resuming or choose **Library → Keep PDF in this browser** while reading.
- **Forget file link** and **Remove PDF copy** work independently and keep your notebook. **Remove from library** asks before deleting the link, saved copy, OCR text and notes. Your original file stays on disk.
- Returning to a highlight restores the previous answer and follow-ups without another provider request. You only need a key for new requests.

## Export and restore

Open **Highlights** or **Bookmarks** in the assistant. Use the export button for Markdown or the arrow next to it for other formats.

| Format | What it contains | When to use it |
| --- | --- | --- |
| Markdown | Reading reflections, decisions, linked evidence, quotes with pages, personal notes, explanations with model names, follow-ups and bookmarks | Review or copy findings into a writing tool |
| Annotated PDF | A separate PDF with highlight comments and named bookmarks in the document outline | Read in a PDF viewer that supports annotations |
| JSON backup | The full notebook, reading guides, current steps, line position, highlight geometry, document identifier, filename and reading position | Restore your editable notes with the original PDF |

To restore, open the original PDF, open the dropdown beside its filename and choose **Import backup**. Only a backup for the same PDF can be imported. A fresh notebook also gets the saved reading position. The importer fills in missing notes and replies and keeps existing edits on conflicts. Importing the same backup again does not duplicate marks. You can export Markdown or JSON directly from **Library** even when you no longer have a local PDF copy.

The annotated copy has different file contents and opens as a separate paper. Its comments include the notes and explanations attached to individual highlights. Use Markdown or JSON for guide reflections. Keep the original PDF together with its JSON backup for migration. The backup excludes PDF bytes and provider credentials. Check the contents of any export before sharing.

## Choose an AI provider

[View the settings screen](docs/ai-settings.png). Model availability and charges depend on your provider account. You can edit the model ID. Each provider has a fixed API endpoint.

| Provider | Initial model ID | API key | Request format |
| --- | --- | --- | --- |
| OpenAI | `gpt-5.4-mini` | [Platform](https://platform.openai.com/api-keys) | [Responses](https://developers.openai.com/api/docs/guides/text) |
| Anthropic | `claude-haiku-5-5` | [Console](https://console.anthropic.com/settings/keys) | [Messages](https://platform.claude.com/docs/en/build-with-claude/working-with-messages) |
| Google Gemini | `gemini-3.1-flash-lite` | [AI Studio](https://aistudio.google.com/apikey) | [OpenAI-compatible chat](https://ai.google.dev/gemini-api/docs/openai) |
| OpenRouter | `openai/gpt-5-mini` | [Dashboard](https://openrouter.ai/settings/keys) | [Chat completions](https://openrouter.ai/docs/api/reference/overview) |
| ThaiLLM | `pathumma-thaillm-qwen3-8b-think-3.0.0` | [ThaiLLM Playground](https://playground.thaillm.or.th/) | Chat completions over HTTPS |
| Agnes AI | `agnes-3.0-flash` | [Agnes AI Platform](https://platform.agnes-ai.com/) | [Chat completions](https://www.agnes-ai.com/en/docs/agnes-30-flash) |

For [**AI settings → Agnes AI**](docs/agnes-ai.png), paste your [international platform key](https://www.agnes-ai.com/en/docs/quickstart) without the `Bearer` prefix. Confirm sharing with Agnes AI and save. ResearchPal adds the authorization header and uses `https://apihub.agnes-ai.com/v1/chat/completions` for explanations, follow-up questions and AI Guide.

For Thai explanations, select [**AI settings → ThaiLLM**](docs/thaillm.png), paste your key into **API key**, set **Explanation language** to **Thai**, allow sharing with ThaiLLM and save. ResearchPal uses `https://thaillm.or.th/api/v1/chat/completions` with bearer authentication, `max_tokens` of 2048 and `temperature` of 0.3. The reader displays the final answer and drops separately marked thinking text.

With Thai selected, ResearchPal gives ThaiLLM instructions in Thai even when you highlight an English passage. If the final reply has no Thai text, your highlight stays available and the app offers **Try again**. A retry sends a new provider request only when you choose it.

Accepting the reader terms leaves AI off. You grant permission separately for the selected provider in the current session. Changing providers or replacing an active key requires a fresh choice. **Auto-explain** starts off each time you connect, even if an older version saved it as on. **Forget key** disconnects the provider.

**Save settings** keeps the key in memory for the current session. It does not perform a paid validation call. If the first request is rejected, check your key, the model ID, account access and quota, then retry the saved highlight.

## Privacy and scope

- Read aloud sends text to an on-device voice through the native macOS, browser or Android speech engine. ResearchPal stores only the voice choice and playback speed as speech preferences. It does not record audio or send text to a speech provider.
- ResearchPal renders the PDF locally. PDF bytes, filenames and personal notes stay on your device. An explanation request includes the selected passage and optional question. AI Guide sends extracted text and page numbers for the pages you choose, which can include the whole paper. Both use your chosen model and language.
- On macOS and in a browser, the key travels through the local server in a request header and is forwarded over HTTPS to the chosen provider. Tablet apps send requests directly to that provider over HTTPS. ResearchPal keeps the key out of notes, persistent storage and logs. **Forget key**, ending the session or reloading clears it. Putting a tablet app in the background may keep its session alive.
- The provider can process submitted text according to its own policy. For confidential work, check permission to share excerpts. Use manual mode or leave the key unset if you need to read offline.
- File links stay local and are excluded from notebook exports. The Mac app stores file bookmarks under `~/Library/Application Support/com.anusornc.ResearchPal/PDFLinks/`. **Forget file link** and **Remove from library** delete the bookmark. ResearchPal requests read access only to files you choose. The reader can retain a reference to each selected file for this session. A short-lived browser worker can hold the active file link across a refresh, or temporarily hold the selected file when linking is unavailable. The tab’s history entry stores the paper identifier and a random reference to that worker.
- The library uses IndexedDB for notebooks, file links, optional PDF copies and any OCR text you choose to remember. Local storage holds preferences, reading positions, the last paper identifier and a temporary record of pending changes until a write completes. Existing highlights from the earlier local-storage format migrate when you open the same PDF. No SQLite installation is needed.
- Data is stored unencrypted in the current browser profile for this local address, including the port. Each PDF is identified by a SHA-256 digest of its contents. Clearing site data, private browsing and browser storage limits can remove saved work. Download backups regularly and before changing browser, port or computer.
- Highlights are overlays. The original file stays unchanged. The app supports unlocked PDFs up to 120 MB. For image-only pages, use the built-in **Recognize text** tool. Select up to 6,000 characters on a single page. Unusual text order, equations and multi-column layouts can affect extraction. Check the quoted passage against the original.
- An explanation is a reading aid. Verify it against the source. The provider receives only the text included in each request. ResearchPal does not fetch cited papers.
- Keep the server bound to loopback. This build is for one person on a trusted computer. Public hosting would require a separate authentication, transport and credential design.

## Develop and verify

[How this project uses ECC](docs/ECC.md) covers the development workflow and the differences between the coding assistant and the reading assistant.

| Path | Responsibility |
| --- | --- |
| `src/reader/` | PDF.js rendering, selections, search, on-device speech, guide templates, section and line recognition, library, bookmarks, backups and PDF export |
| `src/tablet/`, `ios/`, `android/` | Tablet transport, file sharing, native projects and Android on-device speech |
| `macos/`, `scripts/macos.ts` | AppKit window, file handling and bundled loopback server |
| `src/ocr/` | Browser worker, OpenThai detection and decoding, region selection, progress, corrections and optional local persistence |
| `src/components/` | Reader header, guide chooser and prompts, library, assistant, notebook, language selection and key entry |
| `src/legal/` | English and Thai terms, privacy disclosures, license downloads and versioned local acceptance |
| `scripts/licenses.ts` | Dependency inventory, package and PDF.js notices, and optional registry verification |
| `src/shared/contracts.ts` | Shared TypeScript request types, validation, providers and model defaults |
| `server/api.ts` | Origin checks, bounded JSON input, authorization and safe API errors |
| `server/providers.ts` | Explanation instructions, provider adapters, timeout and plain-text response parsing |
| `scripts/sample.ts` | Reproducible four-page sample PDF and removable annotations |
| `scripts/scan.ts` | Image-only practice PDF with two pages of printed Thai and English |
| `tests/` | Vitest, loopback HTTP tests and Playwright browser journeys |

```sh
npx playwright install chromium --only-shell
npm run check
```

The check verifies dependency licenses offline, then runs unit and HTTP tests with coverage, TypeScript checking, the production build and browser tests. Playwright uses isolated local ports 4187 and 4188. Vitest checks the bundled model files against their checksums. Playwright drops generated PDFs from disk, tests moved and replaced files, and verifies a restart in an isolated browser profile. Tests simulate the native picker and permission choices using real browser file handles. Playwright also runs the real OCR models, selects text from the sample and exercises corrections, saved text, search and guides. The speech tests use a simulated speech device to exercise playback, local voice selection, missing voices and cancellation without playing audio. A test-only preload replaces outbound provider calls. Tests use synthetic keys and never need provider credits. Unit coverage thresholds apply to the API, adapters, shared contracts, annotation logic and persistence. Browser flows are verified separately.

Use `npm run sample` to regenerate the sample. It is an original teaching brief based on [Cepeda et al. (2006)](https://pubmed.ncbi.nlm.nih.gov/16719566/) and [Cepeda et al. (2008)](https://pubmed.ncbi.nlm.nih.gov/19076480/). The graph is illustrative. Its plotted values are hypothetical.

The scanned practice paper is included. To regenerate it, use `npm run sample:scan` with Playwright Chromium and fonts that support Thai. The reference sample uses Tahoma, Arial and Georgia. Its study and results are fictional.

### Verify dependency licenses

Run `npm run licenses:check` after `npm ci` to check the [dependency inventory](docs/DEPENDENCIES.md), installed package manifests and notices offline. For optional platform packages that may be absent locally, `npm run licenses:check -- --registry` also compares every locked name, version, declared license and integrity value with the public npm registry. It queries npm by package name and version.

When updating a dependency, review its actual license, bundled assets and attribution requirements in [Third-party notices](docs/THIRD_PARTY.md). Run `npm run licenses:refresh`, inspect the generated changes and run `npm run check` before publishing.

## License and commercial use

Anusorn Chaikaew makes ResearchPal available under the [PolyForm Noncommercial License 1.0.0](LICENSE). This is a source-available license.

**Free use.** You can use and adapt ResearchPal for noncommercial purposes, including personal study. Schools, universities and public research organizations can use it regardless of funding. The license also covers charities, government institutions and other organizations listed in its **Noncommercial Organizations** section.

**Commercial use.** If your use falls outside those permissions, [request a paid commercial license from Anusorn Chaikaew](https://github.com/anusornc/ResearchPal/issues/new?title=Commercial+license+inquiry&body=I+would+like+to+discuss+a+commercial+license+for+ResearchPal.+How+can+we+continue+privately%3F). Examples include using ResearchPal for commercial R&D, integrating it into a paid product or running a paid reading service. GitHub issues are public. Keep business details, contact information, papers and API keys private. An inquiry does not grant permission.

**Redistribution.** Follow the [license terms](LICENSE) and pass along the required attribution in [NOTICE](NOTICE). The original ResearchPal code, documentation and samples are covered. [Third-party libraries, fonts and OCR models](docs/THIRD_PARTY.md) keep their own licenses. The software license does not change the rights to papers you open or notes you write.
