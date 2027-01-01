import AppKit
import UniformTypeIdentifiers
import WebKit

// Exercise the synced iPad web assets without a Node server or any real user
// data. Native UIKit, sharing and plugins still require an iPad build.
final class Scheme: NSObject, WKURLSchemeHandler {
  let folder = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
    .appendingPathComponent("ios/App/App/public")
  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    let url = task.request.url!
    let file = folder.appendingPathComponent(
      url.path == "/" || url.path.isEmpty ? "index.html" : url.path)
    guard url.host == "localhost", file.standardizedFileURL.path.hasPrefix(folder.path + "/") else {
      task.didFailWithError(URLError(.badURL))
      return
    }
    do {
      let data = try Data(contentsOf: file)
      let mime =
        UTType(filenameExtension: file.pathExtension)?.preferredMIMEType
        ?? "application/octet-stream"
      let response = HTTPURLResponse(
        url: url, statusCode: 200, httpVersion: "HTTP/1.1",
        headerFields: ["Content-Type": mime, "Content-Length": String(data.count)])!
      task.didReceive(response)
      task.didReceive(data)
      task.didFinish()
    } catch {
      print(file.lastPathComponent)
      task.didFailWithError(error)
    }
  }
  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
let app = NSApplication.shared
let cfg = WKWebViewConfiguration()
cfg.websiteDataStore = .nonPersistent()
cfg.setURLSchemeHandler(Scheme(), forURLScheme: "capacitor")
cfg.userContentController.addUserScript(
  WKUserScript(
    source:
      "window.errs=[];window.onerror=(m)=>errs.push(m);window.onunhandledrejection=(e)=>errs.push(e.reason.message)",
    injectionTime: .atDocumentStart, forMainFrameOnly: true))
let window = NSWindow(
  contentRect: NSMakeRect(0, 0, 1024, 768), styleMask: [.titled], backing: .buffered, defer: false)
let view = WKWebView(frame: window.contentView!.bounds, configuration: cfg)
window.contentView = view
window.makeKeyAndOrderFront(nil)
view.load(URLRequest(url: URL(string: "capacitor://localhost/")!))
@MainActor func check(_ condition: String) async throws {
  for _ in 0..<100 {
    if (try? await view.evaluateJavaScript(condition)) as? Bool == true {
      print("Passed", condition)
      return
    }
    try await Task.sleep(for: .milliseconds(200))
  }
  print("Timeout", condition)
  print(try await view.evaluateJavaScript("JSON.stringify(window.errs)") ?? "no UI")
  exit(1)
}
Task { @MainActor in
  do {
    try await check("!!document.querySelector('.agree-line input')")
    try await view.evaluateJavaScript("document.querySelector('.agree-line input').click()")
    try await check("document.querySelector('.welcome-actions .primary')?.disabled === false")
    try await view.evaluateJavaScript("document.querySelector('.welcome-actions .primary').click()")
    try await check("!!document.querySelector('.textLayer span[data-run]')")
    try await view.evaluateJavaScript("document.querySelector('.paper-title button').click()")
    try await check("!!document.querySelector('.paper-options')")
    try await view.evaluateJavaScript(
      "Array.from(document.querySelectorAll('.paper-options button')).find(b=>b.textContent.includes('Open scanned sample')).click()"
    )
    try await check("!!document.querySelector('.scan-warning button')")
    try await view.evaluateJavaScript("document.querySelector('.scan-warning button').click()")
    try await check("!!document.querySelector('.ocr-dialog .primary')")
    try await view.evaluateJavaScript("document.querySelector('.ocr-dialog .primary').click()")
    try await check("document.querySelector('.textLayer')?.textContent.includes('บทคัดย่อ')")
    try await view.evaluateJavaScript("document.querySelector('.find-tool').click()")
    try await check("document.activeElement === document.querySelector('.find-field input')")
    try await view.evaluateJavaScript("""
      const field = document.querySelector('.find-field input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'บทคัดย่อ')
      field.dispatchEvent(new Event('input', {bubbles: true}))
      """)
    try await check("document.querySelector('.find-results mark')?.textContent === 'บทคัดย่อ'")
    try await view.evaluateJavaScript("document.querySelector('.find-results button').click()")
    try await check("!document.querySelector('.find-results') && !!document.querySelector('.sheet[data-page=\"1\"] .search-hit')")
    try await view.evaluateJavaScript("document.querySelector('[aria-label=\"Close search\"]').click()")
    try await check("!document.querySelector('.find-bar, .search-hit, .search-other') && !window.errs.length")
    exit(0)
  } catch {
    print(error)
    exit(1)
  }
}
app.run()
