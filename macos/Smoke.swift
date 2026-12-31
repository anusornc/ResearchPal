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
                let fileMenu = NSApp.mainMenu?.item(withTitle: "File")?.submenu
                guard let library = fileMenu?.item(withTitle: "Library…"), validateMenuItem(library) else {
                    throw CocoaError(.validationMissingMandatoryProperty)
                }
                readerCommand(library)
                try await waitFor("document.querySelector('.library-dialog[open]') != null")
                try await reader.evaluateJavaScript("document.querySelector('.library-dialog .dialog-heading button').click()")
                try await waitFor("document.querySelector('.library-dialog') == null")
                print("Native Library command opened the reader library")
                let pdf = Bundle.main.resourceURL!.appendingPathComponent("dist/scanned-reading.pdf")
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
                smokePassed = true
                NSApp.terminate(nil)
            } catch {
                print("Native smoke failed: \(error)")
                exit(1)
            }
        }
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
