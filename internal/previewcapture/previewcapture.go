// Package previewcapture holds the script that turns a page a browser shows into the files
// of an HTML preview bundle (internal/previewbundle). The CLI's Storybook capture runs it
// through Playwright, and the browser extension bundles it.
package previewcapture

import _ "embed"

// PageCaptureScript is page-capture.mjs, a JavaScript module without imports.
//
//go:embed page-capture.mjs
var PageCaptureScript []byte
