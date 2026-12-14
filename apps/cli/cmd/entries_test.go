package cmd

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/xuri/excelize/v2"
)

func TestEntriesCommandExtractsMaxLengthFromAppleStrings(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "Localizable.strings")
	content := []byte(`/* Max length: 24 */
"cta" = "Continue";
`)
	if err := os.WriteFile(path, content, 0o600); err != nil {
		t.Fatal(err)
	}

	root := newRootCmd("test")
	out := bytes.NewBuffer(nil)
	root.SetOut(out)
	root.SetErr(out)
	root.SetArgs([]string{"entries", path})
	if err := root.Execute(); err != nil {
		t.Fatalf("execute entries: %v", err)
	}

	var payload map[string]json.RawMessage
	if err := json.Unmarshal(out.Bytes(), &payload); err != nil {
		t.Fatalf("decode output: %v", err)
	}

	var plain string
	if err := json.Unmarshal(payload["cta"], &plain); err == nil {
		t.Fatalf("expected enriched cta payload, got plain string %q", plain)
	}

	var enriched struct {
		Text      string `json:"text"`
		MaxLength int    `json:"maxLength"`
	}
	if err := json.Unmarshal(payload["cta"], &enriched); err != nil {
		t.Fatalf("decode enriched cta: %v", err)
	}
	if enriched.Text != "Continue" || enriched.MaxLength != 24 {
		t.Fatalf("unexpected enriched payload: %+v", enriched)
	}
}

func TestEntriesCommandIncludesFormatJSDescriptions(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "en-US.json")
	content := []byte(`{
  "checkout.submit": {"defaultMessage": "Submit", "description": "Checkout CTA"},
  "home.title": {"defaultMessage": "Home"}
}`)
	if err := os.WriteFile(path, content, 0o600); err != nil {
		t.Fatal(err)
	}

	root := newRootCmd("test")
	out := bytes.NewBuffer(nil)
	root.SetOut(out)
	root.SetErr(out)
	root.SetArgs([]string{"entries", path})
	if err := root.Execute(); err != nil {
		t.Fatalf("execute entries: %v", err)
	}

	var payload map[string]json.RawMessage
	if err := json.Unmarshal(out.Bytes(), &payload); err != nil {
		t.Fatalf("decode output: %v", err)
	}

	var home string
	if err := json.Unmarshal(payload["home.title"], &home); err != nil {
		t.Fatalf("home.title decode: %v", err)
	}
	if home != "Home" {
		t.Fatalf("home.title = %q, want Home", home)
	}

	var submit struct {
		Text    string `json:"text"`
		Context string `json:"context"`
	}
	if err := json.Unmarshal(payload["checkout.submit"], &submit); err != nil {
		t.Fatalf("checkout.submit decode: %v", err)
	}
	if submit.Text != "Submit" || submit.Context != "Checkout CTA" {
		t.Fatalf("unexpected checkout.submit payload: %+v", submit)
	}
}

func TestEntriesCommandSRXUsesStrictFormatJSDetection(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "en.json")
	content := []byte(`{
  "plain": "One. Two.",
  "formatjs": {"defaultMessage": "Hello. World."}
}`)
	if err := os.WriteFile(path, content, 0o600); err != nil {
		t.Fatal(err)
	}

	root := newRootCmd("test")
	out := bytes.NewBuffer(nil)
	root.SetOut(out)
	root.SetErr(out)
	root.SetArgs([]string{"entries", path, "--srx", "default"})
	if err := root.Execute(); err != nil {
		t.Fatalf("execute entries: %v", err)
	}

	payload, err := decodeEntriesCommandStrings(out.Bytes())
	if err != nil {
		t.Fatalf("decode output: %v", err)
	}
	if payload["plain#srx.0"] != "One." || payload["plain#srx.1"] != " Two." {
		t.Fatalf("expected plain json value to split, got %#v", payload)
	}
	for key := range payload {
		if strings.HasPrefix(key, "formatjs#srx.") {
			t.Fatalf("expected formatjs entry to stay unsplit, got key %q in %#v", key, payload)
		}
	}
}

func TestEntriesCommandSplitsMarkdownWithSRXFlag(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "guide.md")
	if err := os.WriteFile(path, []byte("Intro sentence. Second sentence.\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	root := newRootCmd("test")
	out := bytes.NewBuffer(nil)
	root.SetOut(out)
	root.SetErr(out)
	root.SetArgs([]string{"entries", path, "--srx", "default"})
	if err := root.Execute(); err != nil {
		t.Fatalf("execute entries: %v", err)
	}

	payload, err := decodeEntriesCommandStrings(out.Bytes())
	if err != nil {
		t.Fatalf("decode output: %v", err)
	}
	foundSplit := false
	for key := range payload {
		if strings.Contains(key, "#srx.") {
			foundSplit = true
			break
		}
	}
	if !foundSplit {
		t.Fatalf("expected markdown entries to include srx span keys, got %#v", payload)
	}
}

func TestEntriesCommandSplitsWithSRXFlag(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "en.json")
	if err := os.WriteFile(path, []byte(`{"hello":"Hello. World."}`), 0o600); err != nil {
		t.Fatal(err)
	}

	root := newRootCmd("test")
	out := bytes.NewBuffer(nil)
	root.SetOut(out)
	root.SetErr(out)
	root.SetArgs([]string{"entries", path, "--srx", "default"})
	if err := root.Execute(); err != nil {
		t.Fatalf("execute entries: %v", err)
	}

	payload, err := decodeEntriesCommandStrings(out.Bytes())
	if err != nil {
		t.Fatalf("decode output: %v", err)
	}
	if payload["hello#srx.0"] != "Hello." || payload["hello#srx.1"] != " World." {
		t.Fatalf("unexpected payload: %#v", payload)
	}
}

func TestEntriesCommandOutputsParsedEntries(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "en.json")
	if err := os.WriteFile(path, []byte(`{"title":"Hello","nested":{"cta":"Click"}}`), 0o600); err != nil {
		t.Fatal(err)
	}

	root := newRootCmd("test")
	out := bytes.NewBuffer(nil)
	root.SetOut(out)
	root.SetErr(out)
	root.SetArgs([]string{"entries", path})
	if err := root.Execute(); err != nil {
		t.Fatalf("execute entries: %v", err)
	}

	var payload map[string]string
	if decoded, err := decodeEntriesCommandStrings(out.Bytes()); err != nil {
		t.Fatalf("decode output: %v", err)
	} else {
		payload = decoded
	}
	if payload["title"] != "Hello" || payload["nested.cta"] != "Click" {
		t.Fatalf("unexpected payload: %+v", payload)
	}
}

func TestEntriesCommandUsesLocaleForXCStrings(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "Localizable.xcstrings")
	content := []byte(`{
  "sourceLanguage": "en",
  "strings": {
    "hello": {
      "localizations": {
        "en": {
          "stringUnit": {
            "state": "translated",
            "value": "Hello"
          }
        },
        "fr": {
          "stringUnit": {
            "state": "translated",
            "value": "Bonjour"
          }
        }
      }
    }
  }
}`)
	if err := os.WriteFile(path, content, 0o600); err != nil {
		t.Fatal(err)
	}

	root := newRootCmd("test")
	out := bytes.NewBuffer(nil)
	root.SetOut(out)
	root.SetErr(out)
	root.SetArgs([]string{"entries", path, "--locale", "fr"})
	if err := root.Execute(); err != nil {
		t.Fatalf("execute entries: %v", err)
	}

	var payload map[string]string
	if decoded, err := decodeEntriesCommandStrings(out.Bytes()); err != nil {
		t.Fatalf("decode output: %v", err)
	} else {
		payload = decoded
	}
	if payload["hello"] != "Bonjour" {
		t.Fatalf("expected French target locale value, got %+v", payload)
	}
}

func TestEntriesCommandUsesLocaleForCSV(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "translations.csv")
	content := []byte("id,en,fr\nhello,Hello,Bonjour\n")
	if err := os.WriteFile(path, content, 0o600); err != nil {
		t.Fatal(err)
	}

	root := newRootCmd("test")
	out := bytes.NewBuffer(nil)
	root.SetOut(out)
	root.SetErr(out)
	root.SetArgs([]string{"entries", path, "--locale", "fr"})
	if err := root.Execute(); err != nil {
		t.Fatalf("execute entries: %v", err)
	}

	var payload map[string]string
	if decoded, err := decodeEntriesCommandStrings(out.Bytes()); err != nil {
		t.Fatalf("decode output: %v", err)
	} else {
		payload = decoded
	}
	if payload["hello"] != "Bonjour" {
		t.Fatalf("expected French CSV column value, got %+v", payload)
	}
}

func TestEntriesCommandParsesSubtitleCues(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "en.srt")
	content := []byte("1\n00:00:00,000 --> 00:00:01,000\nHello\n\n")
	if err := os.WriteFile(path, content, 0o600); err != nil {
		t.Fatal(err)
	}

	root := newRootCmd("test")
	out := bytes.NewBuffer(nil)
	root.SetOut(out)
	root.SetErr(out)
	root.SetArgs([]string{"entries", path})
	if err := root.Execute(); err != nil {
		t.Fatalf("execute entries: %v", err)
	}

	var payload map[string]string
	if decoded, err := decodeEntriesCommandStrings(out.Bytes()); err != nil {
		t.Fatalf("decode output: %v", err)
	} else {
		payload = decoded
	}
	if payload["srt.0001"] != "Hello" {
		t.Fatalf("expected srt cue payload, got %+v", payload)
	}
}

func TestEntriesCommandAlignsMarkdownTargetToSourceKeys(t *testing.T) {
	dir := t.TempDir()
	sourcePath := filepath.Join(dir, "guide.md")
	targetPath := filepath.Join(dir, "guide-fr.md")
	source := []byte("# Guide\n\nExisting intro.\n\nExisting outro.\n")
	target := []byte("# Guide\n\nIntro existant.\n\nConclusion existante.\n")
	if err := os.WriteFile(sourcePath, source, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(targetPath, target, 0o600); err != nil {
		t.Fatal(err)
	}

	sourceEntries, err := (translationfileparser.MarkdownParser{}).Parse(source)
	if err != nil {
		t.Fatalf("parse source: %v", err)
	}
	introKey := findEntriesTestKeyByValue(sourceEntries, "Existing intro.")
	outroKey := findEntriesTestKeyByValue(sourceEntries, "Existing outro.")
	if introKey == "" || outroKey == "" {
		t.Fatalf("expected source keys for intro/outro, got %#v", sourceEntries)
	}

	root := newRootCmd("test")
	out := bytes.NewBuffer(nil)
	root.SetOut(out)
	root.SetErr(out)
	root.SetArgs([]string{"entries", targetPath, "--source", sourcePath})
	if err := root.Execute(); err != nil {
		t.Fatalf("execute entries: %v", err)
	}

	var payload map[string]string
	if decoded, err := decodeEntriesCommandStrings(out.Bytes()); err != nil {
		t.Fatalf("decode output: %v", err)
	} else {
		payload = decoded
	}
	if got := strings.TrimSpace(payload[introKey]); got != "Intro existant." {
		t.Fatalf("expected intro mapped to source key %q, got %q (payload=%+v)", introKey, got, payload)
	}
	if got := strings.TrimSpace(payload[outroKey]); got != "Conclusion existante." {
		t.Fatalf("expected outro mapped to source key %q, got %q (payload=%+v)", outroKey, got, payload)
	}
}

func TestEntriesCommandEmitsAsciiDocDocumentEnvelope(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "guide.adoc")
	if err := os.WriteFile(path, []byte("= Guide\n\nExisting intro.\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	root := newRootCmd("test")
	out := bytes.NewBuffer(nil)
	root.SetOut(out)
	root.SetErr(out)
	root.SetArgs([]string{"entries", path})
	if err := root.Execute(); err != nil {
		t.Fatalf("execute entries: %v", err)
	}

	var payload map[string]json.RawMessage
	if err := json.Unmarshal(out.Bytes(), &payload); err != nil {
		t.Fatalf("decode output: %v", err)
	}
	raw, ok := payload[translationfileparser.DocumentEntriesMetaKey]
	if !ok {
		t.Fatalf("missing %s envelope: %#v", translationfileparser.DocumentEntriesMetaKey, payload)
	}
	var meta map[string]any
	if err := json.Unmarshal(raw, &meta); err != nil {
		t.Fatalf("decode envelope: %v", err)
	}
	if meta["format"] != "asciidoc" {
		t.Fatalf("format=%v, want asciidoc", meta["format"])
	}
	if _, ok := payload["adoc.title"]; !ok {
		t.Fatalf("expected adoc.title, got %#v", payload)
	}
}

func TestEntriesCommandAlignsAsciiDocExtensionAliases(t *testing.T) {
	pairs := [][2]string{
		{"guide.adoc", "guide.asciidoc"},
		{"guide.asciidoc", "guide.asc"},
		{"guide.asc", "guide.adoc"},
	}
	for _, pair := range pairs {
		t.Run(pair[0]+"_to_"+pair[1], func(t *testing.T) {
			dir := t.TempDir()
			sourcePath := filepath.Join(dir, pair[0])
			targetPath := filepath.Join(dir, pair[1])
			if err := os.WriteFile(sourcePath, []byte("= Guide\n\nExisting intro.\n"), 0o600); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(targetPath, []byte("= Guide\n\nIntro existant.\n"), 0o600); err != nil {
				t.Fatal(err)
			}

			root := newRootCmd("test")
			out := bytes.NewBuffer(nil)
			root.SetOut(out)
			root.SetErr(out)
			root.SetArgs([]string{"entries", targetPath, "--source", sourcePath})
			if err := root.Execute(); err != nil {
				t.Fatalf("execute entries: %v", err)
			}

			payload, err := decodeEntriesCommandStrings(out.Bytes())
			if err != nil {
				t.Fatalf("decode output: %v", err)
			}
			if payload["adoc.paragraph"] != "Intro existant." {
				t.Fatalf("expected aliased AsciiDoc source alignment, got %#v", payload)
			}
		})
	}
}

func TestEntriesCommandRejectsAsciiDocSourceWithMarkdownTarget(t *testing.T) {
	dir := t.TempDir()
	sourcePath := filepath.Join(dir, "guide.adoc")
	targetPath := filepath.Join(dir, "guide.md")
	if err := os.WriteFile(sourcePath, []byte("= Guide\n\nExisting intro.\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(targetPath, []byte("# Guide\n\nIntro existant.\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	root := newRootCmd("test")
	out := bytes.NewBuffer(nil)
	root.SetOut(out)
	root.SetErr(out)
	root.SetArgs([]string{"entries", targetPath, "--source", sourcePath})
	err := root.Execute()
	if err == nil {
		t.Fatal("expected AsciiDoc source with markdown target to fail")
	}
}

func TestEntriesCommandRejectsMismatchedMarkdownSourceExtension(t *testing.T) {
	dir := t.TempDir()
	sourcePath := filepath.Join(dir, "guide.md")
	targetPath := filepath.Join(dir, "guide-fr.mdx")
	if err := os.WriteFile(sourcePath, []byte("# Guide\n\nExisting intro.\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(targetPath, []byte("# Guide\n\nIntro existant.\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	root := newRootCmd("test")
	out := bytes.NewBuffer(nil)
	root.SetOut(out)
	root.SetErr(out)
	root.SetArgs([]string{"entries", targetPath, "--source", sourcePath})
	err := root.Execute()
	if err == nil {
		t.Fatal("expected mismatched markdown/MDX source extension to fail")
	}
	if !strings.Contains(err.Error(), `source extension ".md" does not match target extension ".mdx"`) {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestEntriesCommandWithoutSourceUsesStructuralSlotKeys(t *testing.T) {
	dir := t.TempDir()
	sourcePath := filepath.Join(dir, "guide.md")
	targetPath := filepath.Join(dir, "guide-fr.md")
	source := []byte("# Guide\n\nExisting intro.\n")
	target := []byte("# Guide\n\nIntro existant.\n")
	if err := os.WriteFile(sourcePath, source, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(targetPath, target, 0o600); err != nil {
		t.Fatal(err)
	}

	sourceEntries, err := (translationfileparser.MarkdownParser{}).Parse(source)
	if err != nil {
		t.Fatalf("parse source: %v", err)
	}
	introKey := findEntriesTestKeyByValue(sourceEntries, "Existing intro.")
	if introKey == "" {
		t.Fatalf("expected source key for intro")
	}

	root := newRootCmd("test")
	out := bytes.NewBuffer(nil)
	root.SetOut(out)
	root.SetErr(out)
	root.SetArgs([]string{"entries", targetPath})
	if err := root.Execute(); err != nil {
		t.Fatalf("execute entries: %v", err)
	}

	var payload map[string]string
	if decoded, err := decodeEntriesCommandStrings(out.Bytes()); err != nil {
		t.Fatalf("decode output: %v", err)
	} else {
		payload = decoded
	}
	if got := strings.TrimSpace(payload[introKey]); got != "Intro existant." {
		t.Fatalf("expected target intro under source slot %q, got %q (payload=%+v)", introKey, got, payload)
	}
}

func findEntriesTestKeyByValue(entries map[string]string, want string) string {
	for key, value := range entries {
		if strings.TrimSpace(value) == want {
			return key
		}
	}
	return ""
}

func decodeEntriesCommandStrings(raw []byte) (map[string]string, error) {
	var payload map[string]json.RawMessage
	if err := json.Unmarshal(raw, &payload); err != nil {
		return nil, err
	}
	out := make(map[string]string, len(payload))
	for key, value := range payload {
		if strings.HasPrefix(key, "__hl_") {
			// Reserved: the document envelope and the file order.
			continue
		}
		var text string
		if err := json.Unmarshal(value, &text); err == nil {
			out[key] = text
			continue
		}
		var record struct {
			Text string `json:"text"`
		}
		if err := json.Unmarshal(value, &record); err != nil {
			return nil, err
		}
		out[key] = record.Text
	}
	return out, nil
}

func TestEntriesCommandReadsXLSXTargetColumnWithSourceLocale(t *testing.T) {
	workbook := excelize.NewFile()
	cells := map[string]string{
		"A1": "Key", "B1": "English", "C1": "French", "D1": "Comment",
		"A2": "home.title", "B2": "Home", "C2": "Accueil", "D2": "Navigation label",
		"A3": "home.cta", "B3": "Start", "C3": "",
	}
	for cell, value := range cells {
		if err := workbook.SetCellValue("Sheet1", cell, value); err != nil {
			t.Fatal(err)
		}
	}
	buffer, err := workbook.WriteToBuffer()
	_ = workbook.Close()
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "strings.xlsx")
	if err := os.WriteFile(path, buffer.Bytes(), 0o600); err != nil {
		t.Fatal(err)
	}

	run := func(args ...string) map[string]json.RawMessage {
		t.Helper()
		root := newRootCmd("test")
		out := bytes.NewBuffer(nil)
		root.SetOut(out)
		root.SetErr(out)
		root.SetArgs(append([]string{"entries", path}, args...))
		if err := root.Execute(); err != nil {
			t.Fatalf("execute entries: %v", err)
		}
		var payload map[string]json.RawMessage
		if err := json.Unmarshal(out.Bytes(), &payload); err != nil {
			t.Fatalf("decode output: %v", err)
		}
		return payload
	}

	type entry struct {
		Text    string `json:"text"`
		Context string `json:"context"`
	}
	decode := func(raw json.RawMessage) entry {
		t.Helper()
		var value entry
		if err := json.Unmarshal(raw, &value); err != nil {
			t.Fatalf("decode entry %s: %v", raw, err)
		}
		return value
	}

	source := run("--locale", "en")
	if got := decode(source["home.title"]); got != (entry{Text: "Home", Context: "Navigation label"}) {
		t.Fatalf("unexpected source entry: %+v", got)
	}

	target := run("--source-locale", "en", "--locale", "fr")
	delete(target, translationfileparser.EntriesOrderMetaKey)
	if len(target) != 1 {
		t.Fatalf("expected only translated cells, got %#v", target)
	}
	if got := decode(target["home.title"]); got != (entry{Text: "Accueil", Context: "Navigation label"}) {
		t.Fatalf("unexpected target entry: %+v", got)
	}
}

func TestEntriesCommandReadsDOCXParagraphsWithContext(t *testing.T) {
	var buffer bytes.Buffer
	writer := zip.NewWriter(&buffer)
	part, err := writer.Create("word/document.xml")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write([]byte(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>` +
		`<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Launch plan</w:t></w:r></w:p>` +
		`<w:p><w:r><w:t>2026</w:t></w:r></w:p>` +
		`</w:body></w:document>`)); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "brief.docx")
	if err := os.WriteFile(path, buffer.Bytes(), 0o600); err != nil {
		t.Fatal(err)
	}

	root := newRootCmd("test")
	out := bytes.NewBuffer(nil)
	root.SetOut(out)
	root.SetErr(out)
	root.SetArgs([]string{"entries", path, "--locale", "en"})
	if err := root.Execute(); err != nil {
		t.Fatalf("execute entries: %v", err)
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(out.Bytes(), &raw); err != nil {
		t.Fatalf("decode output %s: %v", out.Bytes(), err)
	}
	var order []string
	if err := json.Unmarshal(raw[translationfileparser.EntriesOrderMetaKey], &order); err != nil {
		t.Fatalf("decode order %s: %v", out.Bytes(), err)
	}
	if want := []string{"word/document.xml#0"}; !slices.Equal(order, want) {
		t.Fatalf("order = %v, want %v", order, want)
	}
	delete(raw, translationfileparser.EntriesOrderMetaKey)
	payload := map[string]struct {
		Text    string `json:"text"`
		Context string `json:"context"`
	}{}
	for key, value := range raw {
		entry := payload[key]
		if err := json.Unmarshal(value, &entry); err != nil {
			t.Fatalf("decode entry %s: %v", value, err)
		}
		payload[key] = entry
	}
	if len(payload) != 1 {
		t.Fatalf("expected only the lettered paragraph, got %+v", payload)
	}
	got := payload["word/document.xml#0"]
	if got.Text != "Launch plan" || got.Context != "Word body, style Title" {
		t.Fatalf("unexpected entry: %+v", got)
	}
}
