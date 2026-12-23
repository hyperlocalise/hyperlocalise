package translationfileparser

import (
	"strings"
	"testing"
)

// Text files with one string, Cancel, to translate.
var textLayoutFiles = map[string]string{
	"messages.json":  "{\n  \"cancel\": \"Cancel\",\n  \"save\": \"Save 😀\"\n}\n",
	"messages.jsonc": "{\n  \"cancel\": \"Cancel\",\n  \"save\": \"Save 😀\"\n}\n",
	"messages.arb":   "{\n  \"cancel\": \"Cancel\",\n  \"@@locale\": \"fr-FR\",\n  \"save\": \"Save 😀\"\n}\n",
	"messages.yaml":  "# Buttons\ncancel: Cancel\nhelp: |\n  One\n  Two\n# Emoji 😀\nsave: Save 😀\n",
	"messages.csv":   "key,value\ncancel,Cancel\nsave,Save 😀\n",
	"messages.tsv":   "key\tvalue\ncancel\tCancel\nsave\tSave 😀\n",
	"guide.md":       "# Guide 😀\n\nCancel\n\n- One\n- Two\n\n```\ncode\n```\n",
	"guide.mdx":      "# Guide 😀\n\nCancel\n",
	"guide.adoc":     "= Guide\n\nCancel\n",
	"messages.po":    "msgid \"Cancel\"\nmsgstr \"\"\n\nmsgid \"Save\"\nmsgstr \"\"\n",
	"a.strings":      "/* Buttons */\n\"cancel\" = \"Cancel\";\n\"save\" = \"Save 😀\";\n",
	"a.properties":   "# Buttons\ncancel=Cancel\nsave=Save\n",
}

func TestMarshalTargetKeepsByteOrderMarkAndLineEndings(t *testing.T) {
	windows := func(text string) string { return strings.ReplaceAll(text, "\n", "\r\n") }
	layouts := map[string]func(string) string{
		"plain":                        func(text string) string { return text },
		"byte order mark":              func(text string) string { return "\ufeff" + text },
		"Windows lines":                windows,
		"byte order mark, Windows":     func(text string) string { return "\ufeff" + windows(text) },
		"Windows lines, no final line": func(text string) string { return windows(strings.TrimSuffix(text, "\n")) },
	}
	for path, content := range textLayoutFiles {
		for name, layout := range layouts {
			t.Run(path+" "+name, func(t *testing.T) {
				source := []byte(layout(content))
				entries, err := NewDefaultStrategy().Parse(path, source)
				if err != nil {
					t.Fatal(err)
				}
				values := map[string]string{}
				for key, text := range entries {
					if text == "Cancel" {
						values[key] = "Annuler"
					}
				}
				if len(values) != 1 {
					t.Fatalf("found %d strings to translate in %v", len(values), entries)
				}
				out, unmatched, err := MarshalTargetFromSourceWithOptions(path, source, values, "en-US", "fr-FR", TargetFromSourceOptions{})
				if err != nil || unmatched != 0 {
					t.Fatalf("unmatched %d, error %v", unmatched, err)
				}
				translated := strings.Replace(content, "Cancel", "Annuler", 1)
				if strings.HasSuffix(path, ".po") {
					translated = strings.Replace(content, "\"Cancel\"\nmsgstr \"\"", "\"Cancel\"\nmsgstr \"Annuler\"", 1)
				}
				want := layout(translated)
				got := string(out)
				if strings.HasSuffix(name, "no final line") {
					// Some writers end the last line.
					got, want = strings.TrimSuffix(got, "\r\n"), strings.TrimSuffix(want, "\r\n")
				}
				if got != want {
					t.Fatalf("got  %q\nwant %q", got, want)
				}
			})
		}
	}
}

func TestMarshalCSVKeepsExcelLineBreaksInCells(t *testing.T) {
	source := "key,value\r\naddress,\"1 High St\nLondon\"\r\ncancel,Cancel\r\n"
	out, err := MarshalCSV([]byte(source), map[string]string{"cancel": "Annuler\ntout"}, CSVParser{})
	if err != nil {
		t.Fatal(err)
	}
	want := "key,value\r\naddress,\"1 High St\nLondon\"\r\ncancel,\"Annuler\ntout\"\r\n"
	if string(out) != want {
		t.Fatalf("got  %q\nwant %q", out, want)
	}
}

func TestTextLayoutLeavesMixedLineEndings(t *testing.T) {
	plain, layout := splitTextLayout([]byte("a\r\nb\nc\r\n"))
	if string(plain) != "a\r\nb\nc\r\n" || layout.crlf {
		t.Fatalf("got %q, %+v", plain, layout)
	}
}

func TestMarshalYAMLWritesCharactersOutsideTheBasicPlane(t *testing.T) {
	// The file's own private use character and spelled-out escape stay as they are.
	source := "logo: \ue000 😀\npath: 'C:\\U0001F600'\nrare: 𠮷 # 😀\n"
	out, err := MarshalYAML([]byte(source), map[string]string{"logo": "\ue000 🎉𠮷"})
	if err != nil {
		t.Fatal(err)
	}
	want := "logo: \ue000 🎉𠮷\npath: 'C:\\U0001F600'\nrare: 𠮷 # 😀\n"
	if string(out) != want {
		t.Fatalf("got  %q\nwant %q", out, want)
	}
}

func TestMarshalPlainTextKeepsByteOrderMarkAndLineEndings(t *testing.T) {
	source := "\ufeffNeed a hand?\r\nWrite to us\r\n\r\nPay now\r\n"
	out := MarshalPlainText([]byte(source), map[string]string{"txt.0001": "Besoin d'aide ?\nÉcrivez-nous"})
	want := "\ufeffBesoin d'aide ?\r\nÉcrivez-nous\r\n\r\nPay now\r\n"
	if string(out) != want {
		t.Fatalf("got  %q\nwant %q", out, want)
	}
}

func TestMarshalSubtitlesKeepsByteOrderMarkAndLineEndings(t *testing.T) {
	source := "\ufeff1\r\n00:00:01,000 --> 00:00:02,000\r\nHello\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nBye\r\n"
	entries, err := (SubtitleParser{Kind: SubtitleSRT}).Parse([]byte(source))
	if err != nil {
		t.Fatal(err)
	}
	values := map[string]string{}
	for key, text := range entries {
		if text == "Hello" {
			values[key] = "Bonjour\nà tous"
		}
	}
	out, err := MarshalSubtitles([]byte(source), values, SubtitleSRT)
	if err != nil {
		t.Fatal(err)
	}
	want := strings.Replace(source, "Hello", "Bonjour\r\nà tous", 1)
	if string(out) != want {
		t.Fatalf("got  %q\nwant %q", out, want)
	}
}
