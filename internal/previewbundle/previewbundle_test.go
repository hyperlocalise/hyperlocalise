package previewbundle

import (
	"archive/zip"
	"bytes"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"golang.org/x/net/html"
)

type testEntry struct {
	name    string
	data    []byte
	mode    fs.FileMode
	method  uint16
	modTime time.Time
}

func buildZip(t *testing.T, entries []testEntry) []byte {
	t.Helper()
	var out bytes.Buffer
	writer := zip.NewWriter(&out)
	for _, entry := range entries {
		method := entry.method
		if method == 0 && !strings.HasSuffix(entry.name, "/") {
			method = zip.Deflate
		}
		modTime := entry.modTime
		if modTime.IsZero() {
			modTime = time.Date(2026, 12, 18, 0, 0, 0, 0, time.UTC)
		}
		header := &zip.FileHeader{Name: entry.name, Method: method, Modified: modTime}
		mode := entry.mode
		if mode == 0 {
			mode = 0o644
		}
		header.SetMode(mode)
		w, err := writer.CreateHeader(header)
		require.NoError(t, err)
		_, err = w.Write(entry.data)
		require.NoError(t, err)
	}
	require.NoError(t, writer.Close())
	return out.Bytes()
}

// zipFixture zips a fixture folder's contents.
func zipFixture(t *testing.T, dir string) []byte {
	t.Helper()
	files := readFixture(t, dir)
	names := make([]string, 0, len(files))
	for name := range files {
		names = append(names, name)
	}
	sort.Strings(names)
	entries := make([]testEntry, 0, len(names))
	for _, name := range names {
		entries = append(entries, testEntry{name: name, data: files[name]})
	}
	return buildZip(t, entries)
}

func readFixture(t *testing.T, dir string) map[string][]byte {
	t.Helper()
	files := map[string][]byte{}
	root := filepath.Join("testdata", "fixtures", dir)
	require.NoError(t, filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		files[filepath.ToSlash(rel)] = data
		return nil
	}))
	return files
}

func problemCodes(t *testing.T, err error) []string {
	t.Helper()
	var validation *ValidationError
	require.True(t, errors.As(err, &validation), "want a ValidationError, got %v", err)
	codes := make([]string, 0, len(validation.Problems))
	for _, problem := range validation.Problems {
		codes = append(codes, problem.Code)
	}
	return codes
}

func warningCodes(warnings []Problem) map[string]int {
	codes := map[string]int{}
	for _, warning := range warnings {
		codes[warning.Code]++
	}
	return codes
}

func TestValidFixturesRenderThroughTheSameCode(t *testing.T) {
	for _, name := range []string{"storybook-button", "hand-authored-pricing", "figma-product-card"} {
		t.Run(name, func(t *testing.T) {
			result, err := Validate(zipFixture(t, "valid/"+name), DefaultLimits())
			require.NoError(t, err)
			require.True(t, IsDigest(result.Digest))
			require.Equal(t, result.Digest, result.Manifest.Digest)
			page := string(result.Files[EntryPath])
			require.Contains(t, page, `http-equiv="Content-Security-Policy"`)
			require.NotContains(t, strings.ToLower(page), "<script")
			for _, node := range result.Manifest.Nodes {
				require.Contains(t, page, NodeAttribute+`="`+node.ID+`"`)
			}

			// The sanitized archive validates again to the same content and digest.
			archive, err := result.Archive()
			require.NoError(t, err)
			again, err := Validate(archive, DefaultLimits())
			require.NoError(t, err)
			require.Equal(t, result.Files[EntryPath], again.Files[EntryPath])
			require.Empty(t, again.Warnings)
		})
	}
}

func TestStorybookFixtureRemovesActiveAndExternalContent(t *testing.T) {
	result, err := Validate(zipFixture(t, "valid/storybook-button"), DefaultLimits())
	require.NoError(t, err)
	require.Equal(t, "storybook", result.Manifest.Source.Type)
	require.Equal(t, "components-button--primary", result.Manifest.Source.ScreenID)
	require.Equal(t, "screenshot.png", result.Manifest.Screenshot)
	page := string(result.Files[EntryPath])
	require.NotContains(t, page, "onclick")
	require.NotContains(t, page, "googleapis")
	require.NotContains(t, page, "favicon")
	require.NotContains(t, page, `href="/checkout"`)
	require.Contains(t, page, `<link rel="stylesheet" href="assets/button.css"/>`)
	require.Contains(t, page, `srcset="assets/card.png 1x, assets/card@2x.png 2x"`)
	css := string(result.Files["assets/button.css"])
	require.NotContains(t, css, "@import")
	require.Contains(t, css, `url("icons/arrow.png")`)
	warnings := warningCodes(result.Warnings)
	require.Equal(t, 2, warnings[CodeExternalResourceRemoved], "font stylesheet and @import: %v", result.Warnings)
	require.Positive(t, warnings[CodeActiveContentRemoved])
}

func TestHandAuthoredFixtureKeepsLocalResources(t *testing.T) {
	result, err := Validate(zipFixture(t, "valid/hand-authored-pricing"), DefaultLimits())
	require.NoError(t, err)
	require.Equal(t, DefaultVariant, result.Manifest.Source.Variant)
	require.Equal(t, DirectionRTL, result.Manifest.Direction)
	page := string(result.Files[EntryPath])
	require.Contains(t, page, `url("fonts/plex.woff2")`)
	require.Contains(t, page, `url("images/pattern.png")`)
	require.Contains(t, page, `style="font-size: 32px"`)
	require.Empty(t, result.Warnings)
}

// The Figma plugin writes this fixture (apps/figma-plugin/src/frame-preview.test.ts):
// a stored, uncompressed archive with repeated strings on separate nodes.
func TestFigmaFixtureKeepsRepeatedStringsAndReferenceImage(t *testing.T) {
	files := readFixture(t, "valid/figma-product-card")
	names := make([]string, 0, len(files))
	for name := range files {
		names = append(names, name)
	}
	sort.Strings(names)
	entries := make([]testEntry, 0, len(names))
	for _, name := range names {
		entries = append(entries, testEntry{name: name, data: files[name], method: zip.Store})
	}
	result, err := Validate(buildZip(t, entries), DefaultLimits())
	require.NoError(t, err)
	require.Equal(t, "figma", result.Manifest.Source.Type)
	require.Equal(t, "reference.png", result.Manifest.Screenshot)
	keys := map[string]int{}
	for _, node := range result.Manifest.Nodes {
		keys[node.Key]++
	}
	require.Equal(t, 2, keys["cart.add"])
	require.Contains(t, string(result.Files[EntryPath]), `src="images/layer-1.png"`)
	require.Empty(t, result.Warnings)
}

func TestInvalidFixtures(t *testing.T) {
	cases := map[string]string{
		"missing-node":            CodeNodeMissing,
		"duplicate-node":          CodeNodeDuplicate,
		"missing-resource":        CodeResourceMissing,
		"resource-outside-bundle": CodeResourceOutside,
		"unsupported-file":        CodeFileTypeUnsupported,
		"image-type-mismatch":     CodeContentMismatch,
		"nested-root":             CodeNestedRoot,
		"unsupported-version":     CodeVersionUnsupported,
		"invalid-manifest":        CodeManifestInvalid,
		"digest-mismatch":         CodeDigestMismatch,
	}
	entries, err := os.ReadDir(filepath.Join("testdata", "fixtures", "invalid"))
	require.NoError(t, err)
	require.Len(t, entries, len(cases), "every invalid fixture has an expected code")
	for name, code := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := Validate(zipFixture(t, "invalid/"+name), DefaultLimits())
			require.Contains(t, problemCodes(t, err), code)
		})
	}
}

const minimalManifest = `{"format":"hlpreview","version":1,"source":{"type":"html","screenId":"s"},"locale":"en","direction":"ltr","viewport":{"width":320,"height":480},"nodes":[{"id":"t","key":"title"}]}`

func minimalEntries(html string, extra ...testEntry) []testEntry {
	if html == "" {
		html = `<!DOCTYPE html><html><head></head><body><h1 data-hl-node="t">Title</h1></body></html>`
	}
	return append([]testEntry{
		{name: ManifestPath, data: []byte(minimalManifest)},
		{name: EntryPath, data: []byte(html)},
	}, extra...)
}

var pngBytes = []byte("\x89PNG\r\n\x1a\n" + strings.Repeat("\x00", 16))

func TestMaliciousArchives(t *testing.T) {
	cases := []struct {
		name    string
		entries []testEntry
		limits  func(*Limits)
		code    string
	}{
		{"traversal", minimalEntries("", testEntry{name: "../escape.css", data: []byte("a{}")}), nil, CodePathInvalid},
		{"nested traversal", minimalEntries("", testEntry{name: "assets/../../escape.css", data: []byte("a{}")}), nil, CodePathInvalid},
		{"absolute path", minimalEntries("", testEntry{name: "/etc/passwd.css", data: []byte("a{}")}), nil, CodePathInvalid},
		{"backslash", minimalEntries("", testEntry{name: `assets\..\x.css`, data: []byte("a{}")}), nil, CodePathInvalid},
		{"drive letter", minimalEntries("", testEntry{name: "C:/x.css", data: []byte("a{}")}), nil, CodePathInvalid},
		{"symlink", minimalEntries("", testEntry{name: "link.css", data: []byte("/etc/passwd"), mode: fs.ModeSymlink | 0o777}), nil, CodeSymlink},
		{"case collision", minimalEntries("", testEntry{name: "a.css", data: []byte("a{}")}, testEntry{name: "A.css", data: []byte("b{}")}), nil, CodeEntryDuplicate},
		{"second page", minimalEntries("", testEntry{name: "other.html", data: []byte("<p>x</p>")}), nil, CodeFileTypeUnsupported},
		{"executable", minimalEntries("", testEntry{name: "run.js", data: []byte("alert(1)")}), nil, CodeFileTypeUnsupported},
		{"too many entries", minimalEntries("", testEntry{name: "a.css"}, testEntry{name: "b.css"}), func(l *Limits) { l.MaxEntries = 3 }, CodeTooManyEntries},
		{"entry too large", minimalEntries("", testEntry{name: "big.css", data: bytes.Repeat([]byte("a"), 2048)}), func(l *Limits) { l.MaxEntryBytes = 1024 }, CodeEntryTooLarge},
		{"expanded too large", minimalEntries("", testEntry{name: "a.css", data: bytes.Repeat([]byte("a"), 800)}, testEntry{name: "b.css", data: bytes.Repeat([]byte("b"), 800)}), func(l *Limits) { l.MaxExpandedBytes = 1200 }, CodeExpandedTooLarge},
		{"zip bomb", minimalEntries("", testEntry{name: "bomb.css", data: bytes.Repeat([]byte(" "), 4*1024*1024)}), nil, CodeCompressionRatio},
		{"not utf-8", minimalEntries("", testEntry{name: "a.css", data: []byte{0xff, 0xfe, 0x00}}), nil, CodeNotUTF8},
		{"font is not a font", minimalEntries("", testEntry{name: "f.woff2", data: []byte("hello")}), nil, CodeContentMismatch},
		{"no manifest", []testEntry{{name: EntryPath, data: []byte("<p>x</p>")}}, nil, CodeManifestMissing},
		{"no page", []testEntry{{name: ManifestPath, data: []byte(minimalManifest)}}, nil, CodeEntryMissing},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			limits := DefaultLimits()
			if tc.limits != nil {
				tc.limits(&limits)
			}
			_, err := Validate(buildZip(t, tc.entries), limits)
			require.Contains(t, problemCodes(t, err), tc.code)
		})
	}

	t.Run("archive too large", func(t *testing.T) {
		limits := DefaultLimits()
		limits.MaxArchiveBytes = 10
		_, err := Validate(buildZip(t, minimalEntries("")), limits)
		require.Equal(t, []string{CodeArchiveTooLarge}, problemCodes(t, err))
	})
	t.Run("not a zip", func(t *testing.T) {
		_, err := Validate([]byte("<html>"), DefaultLimits())
		require.Equal(t, []string{CodeArchiveInvalid}, problemCodes(t, err))
	})
	t.Run("macOS metadata is left out", func(t *testing.T) {
		result, err := Validate(buildZip(t, minimalEntries("",
			testEntry{name: "__MACOSX/._index.html", data: []byte{0, 1}},
			testEntry{name: ".DS_Store", data: []byte{0, 1}},
		)), DefaultLimits())
		require.NoError(t, err)
		require.NotContains(t, result.Files, ".DS_Store")
		require.Equal(t, 2, warningCodes(result.Warnings)[CodeEntryIgnored])
	})
	t.Run("directories are allowed", func(t *testing.T) {
		_, err := Validate(buildZip(t, minimalEntries("", testEntry{name: "assets/"}, testEntry{name: "assets/a.css", data: []byte("a{}")})), DefaultLimits())
		require.NoError(t, err)
	})
}

func sanitizedPage(t *testing.T, body string, extra ...testEntry) (string, []Problem) {
	t.Helper()
	page := `<!DOCTYPE html><html><head></head><body><h1 data-hl-node="t">Title</h1>` + body + `</body></html>`
	result, err := Validate(buildZip(t, minimalEntries(page, extra...)), DefaultLimits())
	require.NoError(t, err)
	page = string(result.Files[EntryPath])
	// Check the body only: the policy in <head> names the things it blocks.
	start := strings.Index(page, "<body>")
	require.GreaterOrEqual(t, start, 0, page)
	return page[start:], result.Warnings
}

func TestHTMLSanitizerRemovesActiveContent(t *testing.T) {
	image := testEntry{name: "img/a.png", data: pngBytes}
	cases := []struct {
		name, body string
		absent     []string
		present    []string
	}{
		{"script", `<script>alert(1)</script>`, []string{"alert"}, nil},
		{"event handler", `<img src="img/a.png" onerror="alert(1)">`, []string{"onerror", "alert"}, []string{`src="img/a.png"`}},
		{"javascript link", `<a href="javascript:alert(1)">x</a>`, []string{"javascript"}, []string{"<a>x</a>"}},
		{"javascript link with tab", "<a href=\"java\tscript:alert(1)\">x</a>", []string{"script:"}, nil},
		{"fragment link", `<a href="#top">x</a>`, nil, []string{`href="#top"`}},
		{"iframe", `<iframe src="https://evil.test"></iframe>`, []string{"iframe", "evil"}, nil},
		{"srcdoc", `<div srcdoc="&lt;script&gt;"></div>`, []string{"srcdoc"}, nil},
		{"object", `<object data="x.swf"></object><embed src="x.swf">`, []string{"object", "embed", "swf"}, nil},
		{"base", `<base href="https://evil.test/">`, []string{"base", "evil"}, nil},
		{"meta refresh", `<meta http-equiv="refresh" content="0;url=https://evil.test">`, []string{"refresh", "evil"}, nil},
		{"form action", `<form action="https://evil.test"><button formaction="https://evil.test">b</button></form>`, []string{"evil", "action"}, nil},
		{"data url image", `<img src="data:image/png;base64,AAAA">`, []string{"data:"}, nil},
		{"external image", `<img src="https://tracker.test/p.gif">`, []string{"tracker"}, nil},
		{"protocol relative", `<img src="//tracker.test/p.gif">`, []string{"tracker"}, nil},
		{"svg script", `<svg><script>alert(1)</script><a href="javascript:alert(1)"><text>x</text></a></svg>`, []string{"alert", "javascript"}, nil},
		{"svg animation", `<svg><a><set attributeName="href" to="javascript:alert(1)"/><text>x</text></a></svg>`, []string{"javascript", "<set"}, nil},
		{"svg external image", `<svg><image href="https://evil.test/x.png"/><image xlink:href="img/a.png"/></svg>`, []string{"evil"}, []string{`xlink:href="img/a.png"`}},
		{"style attribute url", `<div style="background:url(https://evil.test/x.png)"></div>`, []string{"evil"}, []string{`url(&#34;&#34;)`}},
		{"style element breakout", `<style>a{content:"</style><script>alert(1)</script>"}</style>`, []string{"<script"}, nil},
		{"noscript", `<noscript><p title="</noscript><img src=img/a.png onerror=alert(1)>"></p></noscript>`, []string{"onerror", "alert"}, nil},
		{"comment", `<!-- <img src=x onerror=alert(1)> -->`, []string{"onerror"}, nil},
		{"srcset mix", `<img srcset="img/a.png 1x, https://evil.test/b.png 2x, data:image/png;base64,AA,BB 3x">`, []string{"evil", "data:"}, []string{`srcset="img/a.png 1x"`}},
		{"root relative", `<img src="/img/a.png?v=1">`, nil, []string{`src="img/a.png"`}},
		{"percent encoded", `<img src="img/%61.png">`, nil, []string{`src="img/a.png"`}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			page, _ := sanitizedPage(t, tc.body, image)
			for _, absent := range tc.absent {
				require.NotContains(t, page, absent)
			}
			for _, present := range tc.present {
				require.Contains(t, page, present)
			}
			// Parsing the output again finds no script, handler or external URL.
			assertInert(t, page)
		})
	}
}

// assertInert parses a sanitized page as a browser would and checks that nothing in it
// can run code or load from another host.
func assertInert(t *testing.T, page string) {
	t.Helper()
	doc, err := html.Parse(strings.NewReader(page))
	require.NoError(t, err)
	var visit func(*html.Node)
	visit = func(n *html.Node) {
		if n.Type == html.ElementNode {
			name := strings.ToLower(n.Data)
			require.NotContains(t, []string{"script", "iframe", "object", "embed", "base", "set", "animate"}, name)
			for _, attr := range n.Attr {
				key := strings.ToLower(attr.Key)
				require.False(t, strings.HasPrefix(key, "on"), "event handler %s", key)
				value := strings.ToLower(attr.Val)
				if key == "content" && name == "meta" {
					continue
				}
				require.NotContains(t, value, "javascript:")
				require.NotContains(t, value, "//")
			}
		}
		for child := n.FirstChild; child != nil; child = child.NextSibling {
			visit(child)
		}
	}
	visit(doc)
}

func TestCSSSanitizer(t *testing.T) {
	files := map[string]*archiveFile{
		"css/site.css":     {path: "css/site.css", kind: kindCSS},
		"css/theme.css":    {path: "css/theme.css", kind: kindCSS},
		"img/bg.png":       {path: "img/bg.png", kind: kindImage},
		"fonts/a b.woff2":  {path: "fonts/a b.woff2", kind: kindFont},
		"index.html":       {path: "index.html", kind: kindHTML},
		"css/img/icon.png": {path: "css/img/icon.png", kind: kindImage},
	}
	cases := []struct {
		name, in, want string
		problem        string
	}{
		{"relative url", `a{background:url(../img/bg.png)}`, `a{background:url("../img/bg.png")}`, ""},
		{"quoted url", `a{background:url( "img/icon.png" )}`, `a{background:url("img/icon.png" )}`, ""},
		{"same folder", `a{background:url(img/icon.png)}`, `a{background:url("img/icon.png")}`, ""},
		{"root relative", `a{background:url(/img/bg.png)}`, `a{background:url("../img/bg.png")}`, ""},
		{"font with space", `@font-face{src:url("../fonts/a%20b.woff2") format("woff2")}`, `@font-face{src:url("../fonts/a%20b.woff2") format("woff2")}`, ""},
		{"external url", `a{background:url(https://evil.test/x.png)}`, `a{background:url("")}`, ""},
		{"escaped url", `a{background:\75 rl(https://evil.test/x.png)}`, `a{background:url("")}`, ""},
		{"escaped quoted url", `a{background:u\72 l("https://evil.test/x.png")}`, `a{background:url("")}`, ""},
		{"uppercase url", `a{background:URL(https://evil.test/x.png)}`, `a{background:url("")}`, ""},
		{"comment splits url", `a{background:url/**/(https://evil.test)}`, `a{background:url/**/(https://evil.test)}`, ""},
		{"image-set strings", `a{background:image-set("https://evil.test/a.png" 1x, "../img/bg.png" 2x)}`, `a{background:image-set("" 1x, "../img/bg.png" 2x)}`, ""},
		{"external import", `@import "https://evil.test/x.css"; a{}`, ` a{}`, ""},
		{"external import url", `@import url(https://evil.test/x.css) screen; a{}`, ` a{}`, ""},
		{"local import", `@import "theme.css" screen;`, `@import url("theme.css") screen;`, ""},
		{"namespace kept", `@namespace svg url(http://www.w3.org/2000/svg);`, `@namespace svg url(http://www.w3.org/2000/svg);`, ""},
		{"expression", `a{width:expression(alert(1))}`, `a{width:x-removed(alert(1))}`, ""},
		{"binding", `a{-moz-binding:url(https://evil.test/x.xml#x)}`, `a{x-removed:url("")}`, ""},
		{"behavior", `a{behavior:url(x.htc)}`, `a{x-removed:url("")}`, CodeResourceMissing},
		// A browser reads this as a malformed url() up to the first ")" and a stray ")".
		{"javascript url", `a{background:url(javascript:alert(1))}`, `a{background:url(""))}`, ""},
		{"javascript quoted url", `a{background:url("javascript:alert(1)")}`, `a{background:url("")}`, ""},
		{"data url", `a{background:url(data:image/png;base64,AAAA)}`, `a{background:url("")}`, ""},
		{"bad url", `a{background:url(a b)}`, `a{background:url("")}`, ""},
		{"missing file", `a{background:url(missing.png)}`, `a{background:url("")}`, CodeResourceMissing},
		{"outside", `a{background:url(../../x.png)}`, `a{background:url("")}`, CodeResourceOutside},
		{"wrong kind", `a{background:url(site.css)}`, `a{background:url("")}`, CodeResourceKind},
		{"page is not a resource", `a{background:url(../index.html)}`, `a{background:url("")}`, CodeResourceKind},
		{"escaped class names stay", `.md\:flex{display:flex}`, `.md\:flex{display:flex}`, ""},
		{"strings stay", `a::before{content:"url(https://x.test)"}`, `a::before{content:"url(https://x.test)"}`, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			problems, warnings := &problemList{}, &problemList{}
			sanitizer := &cssSanitizer{resolver: &resolver{files: files, problems: problems, warnings: warnings}}
			require.Equal(t, tc.want, sanitizer.sanitize(tc.in, "css/site.css", "css"))
			if tc.problem == "" {
				require.True(t, problems.empty(), "%v", problems.items)
			} else {
				require.Equal(t, tc.problem, problems.items[0].Code)
			}
		})
	}
}

func TestDigestIgnoresTimestampsAndZipLayout(t *testing.T) {
	files := readFixture(t, "valid/storybook-button")
	entries := func(capturedAt string, modTime time.Time, reverse bool, method uint16) []testEntry {
		names := make([]string, 0, len(files))
		for name := range files {
			names = append(names, name)
		}
		sort.Strings(names)
		if reverse {
			sort.Sort(sort.Reverse(sort.StringSlice(names)))
		}
		out := make([]testEntry, 0, len(names))
		for _, name := range names {
			data := files[name]
			if name == ManifestPath {
				data = bytes.Replace(data, []byte("2026-12-18T00:00:00Z"), []byte(capturedAt), 1)
			}
			out = append(out, testEntry{name: name, data: data, modTime: modTime, method: method})
		}
		return out
	}
	first, err := Validate(buildZip(t, entries("2026-12-18T00:00:00Z", time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC), false, zip.Deflate)), DefaultLimits())
	require.NoError(t, err)
	second, err := Validate(buildZip(t, entries("2027-03-01T12:00:00Z", time.Date(2027, 6, 1, 0, 0, 0, 0, time.UTC), true, zip.Store)), DefaultLimits())
	require.NoError(t, err)
	require.Equal(t, first.Digest, second.Digest)

	// A manifest that states the digest is checked against it.
	withDigest := entries("2026-12-18T00:00:00Z", time.Time{}, false, zip.Deflate)
	for i := range withDigest {
		if withDigest[i].name == ManifestPath {
			withDigest[i].data = bytes.Replace(withDigest[i].data, []byte(`"capturedAt"`), []byte(`"digest": "`+first.Digest+`", "capturedAt"`), 1)
		}
	}
	_, err = Validate(buildZip(t, withDigest), DefaultLimits())
	require.NoError(t, err)

	// Changing an asset, a binding or the screen changes the digest.
	changedAsset := map[string][]byte{}
	for name, data := range files {
		if name != ManifestPath {
			changedAsset[name] = data
		}
	}
	base := Digest(first.Manifest, changedAsset)
	require.Equal(t, first.Digest, base)
	changedAsset["assets/button.css"] = append([]byte(nil), append(changedAsset["assets/button.css"], ' ')...)
	require.NotEqual(t, base, Digest(first.Manifest, changedAsset))
	delete(changedAsset, "assets/button.css")
	changedAsset["assets/button.css"] = files["assets/button.css"]
	rebound := first.Manifest
	rebound.Nodes = append([]Node(nil), first.Manifest.Nodes...)
	rebound.Nodes[0].Key = "checkout.other"
	require.NotEqual(t, base, Digest(rebound, changedAsset))
	otherScreen := first.Manifest
	otherScreen.Viewport.Width = 375
	require.NotEqual(t, base, Digest(otherScreen, changedAsset))
	// Node order in the manifest does not matter.
	reordered := first.Manifest
	reordered.Nodes = []Node{first.Manifest.Nodes[2], first.Manifest.Nodes[0], first.Manifest.Nodes[1]}
	require.Equal(t, base, Digest(reordered, changedAsset))
}

func TestArchiveIsDeterministic(t *testing.T) {
	result, err := Validate(zipFixture(t, "valid/hand-authored-pricing"), DefaultLimits())
	require.NoError(t, err)
	first, err := result.Archive()
	require.NoError(t, err)
	second, err := result.Archive()
	require.NoError(t, err)
	require.Equal(t, first, second)
}

// The editor loads the sanitized copy and checks the same limits as the upload, so a
// bundle whose copy grew past them is refused here instead of failing there.
func TestSanitizedCopyMustFitTheLimits(t *testing.T) {
	// Sanitizing adds a content security policy to the page.
	upload := buildZip(t, minimalEntries(""))
	reader, err := zip.NewReader(bytes.NewReader(upload), int64(len(upload)))
	require.NoError(t, err)
	var expanded int64
	for _, entry := range reader.File {
		expanded += int64(entry.UncompressedSize64)
	}

	t.Run("expanded", func(t *testing.T) {
		limits := DefaultLimits()
		limits.MaxExpandedBytes = expanded
		_, err := Validate(upload, limits)
		require.Equal(t, []string{CodeExpandedTooLarge}, problemCodes(t, err))
		require.Contains(t, err.Error(), "sanitized")
	})
	t.Run("archive", func(t *testing.T) {
		limits := DefaultLimits()
		limits.MaxArchiveBytes = int64(len(upload))
		_, err := Validate(upload, limits)
		require.Equal(t, []string{CodeArchiveTooLarge}, problemCodes(t, err))
		require.Contains(t, err.Error(), "sanitized")
	})
	t.Run("fits", func(t *testing.T) {
		result, err := Validate(upload, DefaultLimits())
		require.NoError(t, err)
		archive, err := result.Archive()
		require.NoError(t, err)
		written, err := writeArchive(result.Files)
		require.NoError(t, err)
		require.Equal(t, written, archive)
	})
}

func TestManifestRefusesUnknownFields(t *testing.T) {
	manifest := strings.Replace(minimalManifest, `"locale"`, `"locael":"en","locale"`, 1)
	_, err := Validate(buildZip(t, []testEntry{
		{name: ManifestPath, data: []byte(manifest)},
		{name: EntryPath, data: []byte(`<h1 data-hl-node="t">x</h1>`)},
	}), DefaultLimits())
	require.Equal(t, []string{CodeManifestInvalid}, problemCodes(t, err))
	require.Contains(t, err.Error(), "locael")
}

func TestRelativeURL(t *testing.T) {
	require.Equal(t, "img/a.png", relativeURL("", "img/a.png"))
	require.Equal(t, "../img/a.png", relativeURL("css", "img/a.png"))
	require.Equal(t, "a.png", relativeURL("css", "css/a.png"))
	require.Equal(t, "../../a.png", relativeURL("css/deep", "a.png"))
	require.Equal(t, "a%20b.png", relativeURL("", "a b.png"))
}
