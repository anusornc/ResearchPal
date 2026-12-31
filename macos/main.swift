import AppKit
import UniformTypeIdentifiers
import WebKit

@MainActor
final class ReaderApp: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate,
                       WKScriptMessageHandler, WKDownloadDelegate, NSMenuItemValidation {
    private let server = Process()
    private let lifetime = Pipe()
    private let output = Pipe()
    private var window: NSWindow!
    private(set) var reader: WKWebView!
    private var ready = false
    private var hasPaper = false
    private var pickerType = UTType.pdf
    private var pendingPDF: URL?
    private var stopping = false
    private var downloads: [WKDownload: (temporary: URL, destination: URL)] = [:]
    #if SMOKE
    var smokePassed = false
    private let port = 49182
    #else
    private let port = 49181
    #endif
    private var origin: String { "http://127.0.0.1:\(port)" }

    func applicationDidFinishLaunching(_ notification: Notification) {
        installMenus()
        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "reader")
        #if SMOKE
        config.websiteDataStore = .nonPersistent()
        #endif
        reader = WKWebView(frame: .zero, configuration: config)
        reader.navigationDelegate = self
        reader.uiDelegate = self
        window = NSWindow(contentRect: NSMakeRect(0, 0, 1280, 820),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "ResearchPal"
        window.contentMinSize = NSSize(width: 640, height: 480)
        window.center()
        #if !SMOKE
        window.setFrameAutosaveName("ResearchPal Reader")
        #endif
        window.isReleasedWhenClosed = false
        window.contentView = reader
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        startServer()
        #if SMOKE
        runSmoke()
        #endif
    }

    private func startServer() {
        server.currentDirectoryURL = Bundle.main.resourceURL!
        server.executableURL = Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers/node")
        server.arguments = ["--experimental-strip-types", "server/main.ts", "--desktop"]
        server.environment = ["PORT": String(port)]
        server.standardInput = lifetime
        server.standardOutput = output
        server.standardError = FileHandle.nullDevice
        server.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async { self?.fail("The local server stopped. Check that port \(self?.port ?? 0) is available and reopen ResearchPal.") }
        }
        do { try server.run() }
        catch { fail("Unable to launch the bundled server. Rebuild ResearchPal."); return }

        // Only trust readiness from our own child, never an HTTP probe of a busy port.
        let pipe = output.fileHandleForReading
        DispatchQueue.global().async {
            let line = String(data: pipe.availableData, encoding: .utf8)
            DispatchQueue.main.async { [weak self] in
                guard let self, !self.stopping, self.server.isRunning else { return }
                guard line == self.origin + "\n" else { self.fail("Could not start the local reader."); return }
                self.reader.load(URLRequest(url: URL(string: self.origin + "/")!))
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in
            if let self, self.reader.url == nil { self.fail("The local reader did not start in time.") }
        }
    }

    private func fail(_ message: String) {
        guard !stopping else { return }
        stopping = true
        reader?.stopLoading()
        reader?.isHidden = true
        #if SMOKE
        print(message)
        exit(1)
        #else
        let alert = NSAlert()
        alert.messageText = "ResearchPal can’t continue"
        alert.informativeText = message
        alert.runModal()
        NSApp.terminate(nil)
        #endif
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationWillTerminate(_ notification: Notification) {
        stopping = true
        try? lifetime.fileHandleForWriting.close()
        if server.isRunning { server.terminate() }
        #if SMOKE
        if !smokePassed { exit(1) }
        #endif
        for file in downloads.values { try? FileManager.default.removeItem(at: file.temporary) }
    }

    func application(_ sender: NSApplication, open urls: [URL]) {
        guard urls.count == 1, let url = urls.first, url.isFileURL, url.pathExtension.lowercased() == "pdf" else {
            let alert = NSAlert()
            alert.messageText = "Open one PDF at a time."
            alert.runModal()
            return
        }
        pendingPDF = url
        if ready { openPDF() }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let state = message.body as? String,
              message.frameInfo.securityOrigin.host == "127.0.0.1",
              message.frameInfo.securityOrigin.port == port else { return }
        switch state {
        case "ready":
            ready = true
            if pendingPDF != nil { openPDF() }
        case "paper": hasPaper = true
        case "empty": hasPaper = false
        case "json": pickerType = .json
        case "pdf": pickerType = .pdf
        default: break
        }
    }

    @objc private func openPDF() {
        guard ready else { NSSound.beep(); return }
        window.makeKeyAndOrderFront(nil)
        reader.evaluateJavaScript("window.dispatchEvent(new Event('researchpal-open'))")
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable ([URL]?) -> Void) {
        guard ready, frame.isMainFrame else { completionHandler(nil); return }
        if pickerType == .pdf, let url = pendingPDF {
            pendingPDF = nil
            completionHandler([url])
            return
        }
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [pickerType]
        panel.beginSheetModal(for: window) { result in
            completionHandler(result == .OK ? panel.urls : nil)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        let local = url.scheme == "http" && url.host == "127.0.0.1" && url.port == port
        if action.shouldPerformDownload && (local || url.absoluteString.hasPrefix("blob:" + origin + "/")) {
            decisionHandler(.download)
        } else if local && url.path == "/" && action.targetFrame?.isMainFrame == true {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
            if url.scheme == "https", action.navigationType == .linkActivated {
                NSWorkspace.shared.open(url)
            }
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        fail("The reader stopped responding. Reopen ResearchPal.")
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { fail("Unable to load the local reader.") }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping @MainActor @Sendable (URL?) -> Void) {
        // WebKit requires a new file. Preserve an existing export until the download completes.
        let begin: (URL) -> Void = { destination in
            let temp = destination.deletingLastPathComponent().appendingPathComponent(".\(UUID().uuidString).download")
            self.downloads[download] = (temp, destination)
            completionHandler(temp)
        }
        #if SMOKE
        begin(smokeDestination)
        #else
        let panel = NSSavePanel()
        panel.nameFieldStringValue = (suggestedFilename as NSString).lastPathComponent
        panel.canCreateDirectories = true
        panel.beginSheetModal(for: window) { result in
            guard result == .OK, let url = panel.url else { completionHandler(nil); return }
            begin(url)
        }
        #endif
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: download) else { return }
        do {
            let manager = FileManager.default
            if manager.fileExists(atPath: file.destination.path) {
                _ = try manager.replaceItemAt(file.destination, withItemAt: file.temporary)
            } else {
                try manager.moveItem(at: file.temporary, to: file.destination)
            }
        } catch {
            try? FileManager.default.removeItem(at: file.temporary)
            NSApp.presentError(error)
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        guard let file = downloads.removeValue(forKey: download) else { return }
        try? FileManager.default.removeItem(at: file.temporary)
        NSApp.presentError(error)
    }

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        item.action == #selector(openPDF) ? ready : hasPaper
    }

    @objc func readerCommand(_ sender: NSMenuItem) {
        guard hasPaper, let command = sender.representedObject as? String else { return }
        reader.evaluateJavaScript("window.dispatchEvent(new Event('researchpal-\(command)'))")
    }

    private func installMenus() {
        let bar = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let item = bar.addItem(withTitle: title, action: nil, keyEquivalent: "")
            let submenu = NSMenu(title: title)
            item.submenu = submenu
            return submenu
        }
        func command(_ menu: NSMenu, _ title: String, _ key: String, _ name: String) {
            let item = menu.addItem(withTitle: title, action: #selector(readerCommand(_:)), keyEquivalent: key)
            item.target = self
            item.representedObject = name
        }
        let app = menu("ResearchPal")
        app.addItem(withTitle: "About ResearchPal", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        command(app, "AI Settings…", ",", "settings")
        app.addItem(.separator())
        app.addItem(withTitle: "Hide ResearchPal", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "Quit ResearchPal", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let file = menu("File")
        file.addItem(withTitle: "Open PDF…", action: #selector(openPDF), keyEquivalent: "o").target = self
        command(file, "Library…", "l", "library")
        file.addItem(.separator())
        file.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let edit = menu("Edit")
        for (title, selector, key) in [("Undo", "undo:", "z"), ("Redo", "redo:", "Z"),
            ("Cut", "cut:", "x"), ("Copy", "copy:", "c"), ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a")] {
            edit.addItem(withTitle: title, action: NSSelectorFromString(selector), keyEquivalent: key)
        }
        edit.addItem(.separator())
        command(edit, "Find in PDF…", "f", "find")
        let windows = menu("Window")
        windows.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        NSApp.windowsMenu = windows
        NSApp.mainMenu = bar
    }
}

let application = NSApplication.shared
let delegate = ReaderApp()
application.setActivationPolicy(.regular)
application.delegate = delegate
application.run()
