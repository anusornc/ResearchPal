import AppKit
import WebKit

// Only compiled into the temporary test bundle. Never interact with the user's library.
@MainActor let smokeDestination = FileManager.default.temporaryDirectory
    .appendingPathComponent("researchpal-\(UUID().uuidString).pdf")

extension ReaderApp {
    func runSmoke() {
        Task {
            defer { try? FileManager.default.removeItem(at: smokeDestination) }
            do {
                try await waitFor("document.querySelector('.agree-line input') !== null")
                try await reader.evaluateJavaScript("""
                    document.querySelector('.agree-line input').click()
                    """)
                try await waitFor("document.querySelector('.welcome-actions .primary')?.disabled === false")
                try await reader.evaluateJavaScript("document.querySelector('.welcome-actions .primary').click()")
                try await waitFor("document.querySelector('.textLayer span') != null && document.querySelector('.sheet canvas')?.width > 0")
                print("WebKit rendered the sample and selectable text")
                try await waitFor("!!window.webkit.messageHandlers.researchPalSpeech")
                try await reader.evaluateJavaScript("""
                    window.boundaries = []
                    window.addEventListener('researchpal-speech-boundary', e => window.boundaries.push(e.detail))
                    document.querySelector('.speech-tool').click()
                    """)
                try await waitFor("document.querySelector('[aria-label=\"Reading voice\"]')?.options.length > 1")
                try await reader.evaluateJavaScript("document.querySelector('.speech-play').click()")
                try await waitFor("window.boundaries.length > 0 && !!document.querySelector('.speech-focus') && !!document.querySelector('.speech-caption mark')")
                try await reader.evaluateJavaScript("document.querySelector('.speech-play').click()")
                try await waitFor("!!document.querySelector('[aria-label=\"Resume reading\"]')")
                try await reader.evaluateJavaScript("document.querySelector('.speech-play').click()")
                try await waitFor("window.boundaries.some(event => event.id !== window.boundaries[0].id)")
                try await reader.evaluateJavaScript("document.querySelector('[aria-label=\"Close read aloud\"]').click()")
                try await waitFor("!document.querySelector('.speech-focus')")
                print("Native speech followed the sample, paused, resumed, advanced and stopped")
                try await waitFor("!!document.querySelector('.guide-trigger[aria-expanded=false]')")
                try await reader.evaluateJavaScript("document.querySelector('[aria-label=\"AI Guide\"]').click()")
                try await waitFor("!!document.querySelector('.skim-setup') && document.querySelector('#key')?.value === '' && !document.querySelector('.ai-dialog')")
                try await waitFor("!!document.querySelector('.guide-trigger[aria-expanded=true]')")
                try await reader.evaluateJavaScript("""
                    const provider = document.querySelector('.dialog-fields select')
                    provider.value = 'agnes'
                    provider.dispatchEvent(new Event('change', { bubbles: true }))
                    """)
                try await waitFor("document.querySelector('.dialog-fields input[placeholder=\"agnes-3.0-flash\"]')?.value === 'agnes-3.0-flash'")
                try await reader.evaluateJavaScript("""
                    const keyInput = document.querySelector('#key')
                    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(keyInput, 'test-api-key-do-not-store')
                    keyInput.dispatchEvent(new Event('input', { bubbles: true }))
                    document.querySelector('.sharing-choice input').click()
                    """)
                try await waitFor("document.querySelector('.settings-dialog footer .primary')?.disabled === false")
                try await reader.evaluateJavaScript("document.querySelector('.settings-dialog footer .primary').click()")
                try await waitFor("!!document.querySelector('.ai-review select')")
                try await reader.evaluateJavaScript("""
                    const scope = document.querySelector('.ai-review select')
                    scope.value = 'current'
                    scope.dispatchEvent(new Event('change', { bubbles: true }))
                    """)
                try await waitFor("document.querySelector('.ai-dialog footer .primary')?.disabled === false")
                try await reader.evaluateJavaScript("document.querySelector('.ai-dialog footer .primary').click()")
                try await waitFor("!!document.querySelector('.skim-mark.current[data-category=goal]') && document.querySelector('.skim-detail')?.textContent.includes('how long we retain')")
                try await waitFor("!!document.querySelector('.guide-trigger[aria-expanded=true]')")
                try await reader.evaluateJavaScript("document.querySelector('[aria-label=\"Next highlight\"]').click()")
                try await waitFor("!!document.querySelector('.skim-mark.current[data-category=method]') && document.querySelector('.skim-detail')?.textContent.includes('separated in time')")
                try await reader.evaluateJavaScript("document.querySelector('[aria-label=\"Close AI Guide\"]').click()")
                try await waitFor("!document.querySelector('.skim-mark') && !!document.querySelector('.guide-trigger[aria-expanded=false]')")
                print("AI Guide required setup, skimmed with simulated Agnes AI and marked its button active only while open")
                let fileMenu = NSApp.mainMenu?.item(withTitle: "File")?.submenu
                guard let library = fileMenu?.item(withTitle: "Library…"), validateMenuItem(library) else {
                    throw CocoaError(.validationMissingMandatoryProperty)
                }
                readerCommand(library)
                try await waitFor("document.querySelector('.library-dialog[open]') != null")
                try await reader.evaluateJavaScript("document.querySelector('.library-dialog .dialog-heading button').click()")
                try await waitFor("document.querySelector('.library-dialog') == null")
                print("Native Library command opened the reader library")
                let editMenu = NSApp.mainMenu?.item(withTitle: "Edit")?.submenu
                guard let find = editMenu?.item(withTitle: "Find in PDF…"), validateMenuItem(find) else {
                    throw CocoaError(.validationMissingMandatoryProperty)
                }
                readerCommand(find)
                try await waitFor("!!document.activeElement?.matches('.find-field input')")
                try await reader.evaluateJavaScript("""
                    const field = document.querySelector('.find-field input')
                    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'effect size')
                    field.dispatchEvent(new Event('input', {bubbles: true}))
                    """)
                try await waitFor("document.querySelector('.find-page')?.textContent === 'Page 4'")
                try await reader.evaluateJavaScript("document.querySelector('.find-results button').click()")
                try await waitFor("!!document.querySelector('.sheet[data-page=\"4\"] .search-hit') && !document.querySelector('.find-results')")
                try await reader.evaluateJavaScript("document.querySelector('[aria-label=\"Close search\"]').click()")
                try await waitFor("!document.querySelector('.find-bar, .search-hit, .search-other')")
                print("Native Find command located a passage on page 4 and cleared its temporary marks")
                let temporary = Bundle.main.bundleURL.deletingLastPathComponent()
                let pdf = temporary.appendingPathComponent("scanned-reading.pdf")
                let renamed = temporary.appendingPathComponent("Renamed paper.pdf")
                try FileManager.default.copyItem(at: Bundle.main.resourceURL!.appendingPathComponent("dist/scanned-reading.pdf"), to: pdf)
                application(NSApp, open: [pdf])
                try await waitFor("document.title.includes('scanned-reading.pdf') && document.querySelector('.sheet canvas')?.width > 0")
                print("Finder PDF opened via WebKit")
                try await waitFor("document.querySelector('.scan-warning button') != null")
                try await reader.evaluateJavaScript("document.querySelector('.scan-warning button').click()")
                try await waitFor("document.querySelector('.ocr-dialog .primary') != null")
                try await reader.evaluateJavaScript("document.querySelector('.ocr-dialog .primary').click()")
                try await waitFor("document.querySelector('.textLayer')?.textContent.includes('Both groups took the same test') && document.querySelector('.textLayer')?.textContent.includes('บทคัดย่อ')")
                print("WebKit recognized English and Thai text offline")
                try await reader.evaluateJavaScript("document.querySelector('.paper-title button').click()")
                try await waitFor("document.querySelector('.paper-options') != null")
                try await reader.evaluateJavaScript("""
                    Array.from(document.querySelectorAll('.paper-options button'))
                      .find(button => button.textContent.includes('Download original PDF')).click()
                    """)
                for _ in 0..<100 {
                    if FileManager.default.fileExists(atPath: smokeDestination.path) { break }
                    try await Task.sleep(for: .milliseconds(100))
                }
                guard try Data(contentsOf: pdf) == Data(contentsOf: smokeDestination) else {
                    throw CocoaError(.fileReadCorruptFile)
                }
                print("Native export matched the opened PDF")
                try FileManager.default.removeItem(at: smokeDestination)
                try await reader.evaluateJavaScript("document.querySelector('[aria-label=\"Next page\"]').click()")
                try await waitFor("document.querySelector('[aria-label=\"Page number\"]')?.value === '2'")
                try await reader.evaluateJavaScript("document.querySelector('[aria-label=\"Bookmark page 2\"]').click()")
                try await waitFor("!!document.querySelector('[aria-label=\"Remove bookmark from page 2\"]')")
                try await reader.evaluateJavaScript("document.querySelector('.paper-title button').click()")
                try await waitFor("!!document.querySelector('.paper-options')")
                try await reader.evaluateJavaScript("""
                    Array.from(document.querySelectorAll('.paper-options button'))
                      .find(button => button.textContent.includes('Open sample paper')).click()
                    """)
                try await waitFor("document.title.includes('Spacing Effect') && !!document.querySelector('.textLayer span')")
                try FileManager.default.moveItem(at: pdf, to: renamed)
                // Discard every JS File reference before selecting the older paper.
                try await reloadReader()
                try await waitFor("document.title.includes('Spacing Effect') && !!document.querySelector('.textLayer span')")
                readerCommand(library)
                try await waitFor("document.querySelector('.library-entry .entry-name')?.textContent.includes('scanned-reading.pdf')")
                try await waitFor("document.querySelector('.library-entry .copy-label')?.textContent.includes('Linked PDF')")
                try await reader.evaluateJavaScript("document.querySelector('.entry-name strong').click()")
                try await waitFor("document.title.includes('Renamed paper.pdf') && !!document.querySelector('[aria-label=\"Remove bookmark from page 2\"]')")
                print("Library reopened a renamed PDF on page 2 with its bookmark without a file panel")
                try await reloadReader()
                try await waitFor("document.title.includes('Renamed paper.pdf') && !!document.querySelector('[aria-label=\"Remove bookmark from page 2\"]')")
                print("Startup restored the last linked PDF without a file panel")
                readerCommand(library)
                try await waitFor("!!document.querySelector('[aria-label^=\"Forget file link\"]')")
                try await reader.evaluateJavaScript("document.querySelector('[aria-label^=\"Forget file link\"]').click()")
                try await waitFor("!!document.querySelector('.library-entry') && !document.querySelector('.library-entry .copy-label')")
                try await reloadReader()
                try await waitFor("document.querySelector('.resume-screen')?.textContent.includes('Renamed paper.pdf')")
                guard FileManager.default.fileExists(atPath: renamed.path),
                      try FileManager.default.contentsOfDirectory(atPath: temporary.appendingPathComponent("TestLinks").path).isEmpty
                else { throw CocoaError(.fileWriteUnknown) }
                print("Forgetting the native link preserved the original PDF and notebook")
                let unrelated = Bundle.main.resourceURL!.appendingPathComponent("dist/spacing-effect.pdf")
                smokeSelection = [unrelated, renamed]
                try await reader.evaluateJavaScript("document.querySelector('[aria-label=\"Library\"]').click()")
                try await waitFor("!!document.querySelector('.link-originals')")
                try await reader.evaluateJavaScript("document.querySelector('.link-originals').click()")
                try await waitFor("document.querySelector('.library-intro')?.textContent.includes('Linked 1 PDF · 1 skipped') && document.querySelectorAll('.library-entry').length === 1")
                try await reader.evaluateJavaScript("document.querySelector('.entry-buttons .secondary').click()")
                try await waitFor("document.title.includes('Renamed paper.pdf') && !!document.querySelector('[aria-label=\"Remove bookmark from page 2\"]')")
                print("Link PDFs reconnected the notes-only entry, skipped an unrelated file and resumed directly")
                // A different revision at the same path must never inherit the notebook.
                try Data(contentsOf: unrelated).write(to: renamed)
                try await reloadReader()
                try await waitFor("document.querySelector('.resume-screen [role=alert]')?.textContent.includes('PDF changed')")
                try FileManager.default.copyItem(at: Bundle.main.resourceURL!.appendingPathComponent("dist/scanned-reading.pdf"), to: pdf)
                smokeSelection = [pdf]
                try await reader.evaluateJavaScript("document.querySelector('.resume-screen .primary').click()")
                try await waitFor("document.title.includes('scanned-reading.pdf') && !!document.querySelector('[aria-label=\"Remove bookmark from page 2\"]')")
                try await reloadReader()
                try await waitFor("document.title.includes('scanned-reading.pdf') && !!document.querySelector('[aria-label=\"Remove bookmark from page 2\"]')")
                guard try FileManager.default.contentsOfDirectory(atPath: temporary.appendingPathComponent("TestLinks").path).count == 1
                else { throw CocoaError(.fileWriteUnknown) }
                print("Changed PDF rejected, correct file relinked and restored on reload")
                try FileManager.default.removeItem(at: pdf)
                try await reloadReader()
                try await waitFor("document.querySelector('.resume-screen [role=alert]')?.textContent.includes('linked PDF is unavailable')")
                try await waitFor("document.querySelector('.resume-file')?.textContent.includes('Page 2 of 2') && document.querySelector('.resume-file')?.textContent.includes('1 bookmark')")
                print("Missing original left the saved page and bookmark ready to reconnect")
                smokePassed = true
                NSApp.terminate(nil)
            } catch {
                print("Native smoke failed: \(error)")
                exit(1)
            }
        }
    }

    private func reloadReader() async throws {
        try await reader.evaluateJavaScript("window.previousReader = true")
        reader.reload()
        try await waitFor("!window.previousReader && document.readyState === 'complete'")
    }

    private func waitFor(_ condition: String) async throws {
        for _ in 0..<120 {
            if (try? await reader.evaluateJavaScript(condition)) as? Bool == true { return }
            try await Task.sleep(for: .milliseconds(100))
        }
        let state = try? await reader.evaluateJavaScript("document.body.innerText.slice(0, 350)")
        print("Timed out on \(condition). Sample UI: \(state ?? "unavailable")")
        throw CocoaError(.validationMissingMandatoryProperty)
    }
}
