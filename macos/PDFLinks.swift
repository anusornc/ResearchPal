import AppKit
import WebKit

// Keep the macOS URL bookmark outside the notebook. Only a PDF supplied by
// AppKit can be registered. Web content can never supply a path to be opened.
@MainActor
final class PDFLinks {
    #if SMOKE
    private let directory = Bundle.main.bundleURL.deletingLastPathComponent().appendingPathComponent("TestLinks")
    #else
    private let directory = URL.applicationSupportDirectory
        .appendingPathComponent("com.anusornc.ResearchPal/PDFLinks", isDirectory: true)
    #endif
    private var selection: [Int: URL] = [:]
    var reopening: URL?

    func selected(_ urls: [URL]) {
        selection = Dictionary(uniqueKeysWithValues: urls.enumerated().map { ($0.offset, $0.element) })
    }

    private func isPDF(_ url: URL) -> Bool {
        guard url.isFileURL, url.pathExtension.lowercased() == "pdf",
              let info = try? url.resourceValues(forKeys: [.isRegularFileKey, .isReadableKey]) else { return false }
        return info.isRegularFile == true && info.isReadable == true
    }

    private func bookmark(_ id: UUID) -> URL {
        directory.appendingPathComponent(id.uuidString)
    }

    private func store(_ url: URL, _ id: UUID) throws {
        let data = try url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true,
                                                attributes: [.posixPermissions: 0o700])
        try data.write(to: bookmark(id), options: .atomic)
    }

    private func resolve(_ id: UUID) throws -> URL? {
        var stale = false
        let data = try Data(contentsOf: bookmark(id))
        let url = try URL(resolvingBookmarkData: data, options: [.withoutUI, .withoutMounting],
                          relativeTo: nil, bookmarkDataIsStale: &stale)
        guard isPDF(url) else { return nil }
        if stale { try? store(url, id) }
        return url
    }

    func handle(_ body: Any, in reader: WKWebView, reply: @escaping ReaderReply) {
        guard let request = body as? [String: String], let action = request["action"] else {
            reply(nil, "Invalid PDF link request")
            return
        }
        if action == "clearSelection" {
            selection.removeAll()
            reply(true, nil)
            return
        }
        if action == "remember" {
            guard let index = Int(request["index"] ?? ""), let url = selection.removeValue(forKey: index),
                  url.lastPathComponent == request["name"], isPDF(url) else {
                reply(nil, nil)
                return
            }
            do {
                let id = UUID()
                try store(url, id)
                reply(id.uuidString, nil)
            } catch { reply(nil, "Could not remember this PDF") }
            return
        }
        guard let value = request["id"], let id = UUID(uuidString: value) else { reply(false, nil); return }
        if action == "forget" {
            try? FileManager.default.removeItem(at: bookmark(id))
            reply(true, nil)
            return
        }
        guard action == "open", let url = try? resolve(id) else { reply(false, nil); return }
        // This event only activates the waiting file input. WebKit receives
        // the URL via runOpenPanelWith and verifies the PDF in the reader.
        reopening = url
        reader.evaluateJavaScript("window.dispatchEvent(new Event('researchpal-file-\(id.uuidString)', { cancelable: true }))") {
            [weak self] result, error in
            let handled = error == nil && result as? Bool == false
            if !handled && self?.reopening == url { self?.reopening = nil }
            reply(handled, nil)
        }
    }
}

// The normal WebKit drop event still owns the file and all PDF processing.
@MainActor
final class ReaderWebView: WKWebView {
    var links: PDFLinks?
    override func performDragOperation(_ sender: any NSDraggingInfo) -> Bool {
        let urls = sender.draggingPasteboard.readObjects(forClasses: [NSURL.self],
            options: [.urlReadingFileURLsOnly: true]) as? [URL]
        links?.selected(Array((urls ?? []).prefix(1)))
        let accepted = super.performDragOperation(sender)
        if !accepted { links?.selected([]) }
        return accepted
    }
}
