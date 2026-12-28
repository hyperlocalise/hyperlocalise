/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
// Safari's engine in a small window, with storage of its own: limit.ts builds and runs this.
// harmonia-limit-webview <address> <id of the storage>. Quits when its input closes.
import AppKit
import WebKit

let app = NSApplication.shared
app.setActivationPolicy(.accessory)

let config = WKWebViewConfiguration()
config.websiteDataStore = WKWebsiteDataStore(
  forIdentifier: UUID(uuidString: CommandLine.arguments[2])!)
let frame = NSRect(x: 20, y: 20, width: 160, height: 100)
let view = WKWebView(frame: frame, configuration: config)

// macOS stops the page of a window that nobody sees.
let window = NSWindow(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: false)
window.contentView = view
window.level = .floating
window.orderFrontRegardless()
let activity = ProcessInfo.processInfo.beginActivity(options: .userInitiated, reason: "Benchmark")

view.load(URLRequest(url: URL(string: CommandLine.arguments[1])!))
DispatchQueue.global().async {
  _ = FileHandle.standardInput.readDataToEndOfFile()
  DispatchQueue.main.async { exit(0) }
}
app.run()
