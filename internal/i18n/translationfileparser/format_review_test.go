package translationfileparser

import (
	"bytes"
	"encoding/json"
	"maps"
	"slices"
	"strings"
	"testing"
)

// Regression tests for the file format review: each names the file that used to
// fail and what it must do now.

func TestJavaPropertiesKeepsUnchangedValuesAsWritten(t *testing.T) {
	template := []byte("title=Caf\\u00e9 open\nmulti=First \\\n    continued\nother=Old\n")
	values, err := JavaPropertiesParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	values["other"] = "New"
	out, err := MarshalJavaProperties(template, values)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	want := "title=Caf\\u00e9 open\nmulti=First \\\n    continued\nother=New\n"
	if string(out) != want {
		t.Fatalf("got\n%s\nwant\n%s", out, want)
	}
}

func TestJavaPropertiesEscapesNonASCIIInASCIIFile(t *testing.T) {
	// A file that spells é as \u00e9 is read as ISO-8859-1 by Java 8; a raw
	// UTF-8 translation would show as mojibake.
	template := []byte("title=Caf\\u00e9\ncta=Pay\n")
	out, err := MarshalJavaProperties(template, map[string]string{"cta": "Payer maintenant 🎉 日本"})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	want := "title=Caf\\u00e9\ncta=Payer maintenant \\uD83C\\uDF89 \\u65E5\\u672C\n"
	if string(out) != want {
		t.Fatalf("got %q, want %q", out, want)
	}
	got, err := JavaPropertiesParser{}.Parse(out)
	if err != nil || got["cta"] != "Payer maintenant 🎉 日本" {
		t.Fatalf("read back %q, %v", got["cta"], err)
	}
}

func TestJavaPropertiesWritesUTF8IntoUTF8File(t *testing.T) {
	template := []byte("title=Café\ncta=Pay\n")
	out, err := MarshalJavaProperties(template, map[string]string{"cta": "日本"})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if string(out) != "title=Café\ncta=日本\n" {
		t.Fatalf("got %q", out)
	}
}

func TestJavaPropertiesReadsAndWritesLatin1(t *testing.T) {
	// ISO-8859-1: "é" is the single byte 0xE9, which is not valid UTF-8.
	template := []byte("title=Caf\xe9\ncta=Pay\n")
	values, err := JavaPropertiesParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse latin-1: %v", err)
	}
	if values["title"] != "Café" {
		t.Fatalf("title = %q, want Café", values["title"])
	}
	out, err := MarshalJavaProperties(template, map[string]string{"cta": "Payé 日本"})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	want := "title=Caf\xe9\ncta=Pay\\u00E9 \\u65E5\\u672C\n"
	if string(out) != want {
		t.Fatalf("got %q, want %q", out, want)
	}
}

func TestJavaPropertiesEscapesNewNonLatin1KeysInLatin1File(t *testing.T) {
	// A key missing from an ISO-8859-1 template must be escaped, not cut to
	// its low byte: "ключ" would otherwise start with ':' and become an empty key.
	template := []byte("greeting=Gr\xfc\xdfe\n")
	out, err := MarshalJavaProperties(template, map[string]string{
		"greeting": "Grüße",
		"ключ":     "З",
		"emoji😀":   "ok",
	})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	want := "greeting=Gr\xfc\xdfe\n" +
		"emoji\\uD83D\\uDE00=ok\n" +
		"\\u043A\\u043B\\u044E\\u0447=\\u0417\n"
	if string(out) != want {
		t.Fatalf("got %q, want %q", out, want)
	}
	values, err := JavaPropertiesParser{}.Parse(out)
	if err != nil {
		t.Fatalf("reparse: %v", err)
	}
	if values["ключ"] != "З" || values["emoji😀"] != "ok" || values["greeting"] != "Grüße" {
		t.Fatalf("reparsed values = %#v", values)
	}
}

func TestJavaPropertiesNewKeyEncodingByFileEncoding(t *testing.T) {
	tests := []struct {
		name     string
		template string
		key      string
		want     string
	}{
		{
			name:     "ascii file with unicode escapes escapes new key",
			template: "title=Caf\\u00e9\n",
			key:      "ключ",
			want:     "title=Caf\\u00e9\n\\u043A\\u043B\\u044E\\u0447=v\n",
		},
		{
			name:     "utf-8 file keeps new key raw",
			template: "title=Café\n",
			key:      "ключ",
			want:     "title=Café\nключ=v\n",
		},
		{
			name:     "latin-1 file escapes latin-1 range key",
			template: "title=Caf\xe9\n",
			key:      "café",
			want:     "title=Caf\xe9\ncaf\\u00E9=v\n",
		},
		{
			name:     "latin-1 file escapes special and non-ascii key characters",
			template: "title=Caf\xe9\n",
			key:      "ключ ru",
			want:     "title=Caf\xe9\n\\u043A\\u043B\\u044E\\u0447\\ ru=v\n",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			out, err := MarshalJavaProperties([]byte(tt.template), map[string]string{tt.key: "v"})
			if err != nil {
				t.Fatalf("marshal: %v", err)
			}
			if string(out) != tt.want {
				t.Fatalf("got %q, want %q", out, tt.want)
			}
			values, err := JavaPropertiesParser{}.Parse(out)
			if err != nil {
				t.Fatalf("reparse: %v", err)
			}
			if values[tt.key] != "v" || values["title"] != "Café" {
				t.Fatalf("reparsed values = %#v", values)
			}
		})
	}
}

func TestJavaPropertiesLatin1OutputEscapesRunesAboveLatin1(t *testing.T) {
	d := propertiesDocument{latin1: true}
	got := string(d.encodeOutput("k=\u00e9\u0417\U0001F600\n"))
	want := "k=\xe9\\u0417\\uD83D\\uDE00\n"
	if got != want {
		t.Fatalf("got %q, want %q", got, want)
	}
}

func TestTOMLKeepsUnchangedValuesAsWritten(t *testing.T) {
	template := []byte("note = \"\"\"\nTwo\nlines\"\"\"\nraw = 'C:\\path'\n")
	values, err := TOMLParser{}.Parse(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	out, err := MarshalTOML(template, values)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if string(out) != string(template) {
		t.Fatalf("got\n%s\nwant\n%s", out, template)
	}
}

func TestTOMLMultilineTranslationKeepsLineBreaks(t *testing.T) {
	template := []byte("note = \"\"\"\nTwo\nlines\"\"\"\n")
	out, err := MarshalTOML(template, map[string]string{"note": "Deux\nlignes \"citées\" \\ fin\ttab"})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	want := "note = \"\"\"\nDeux\nlignes \\\"citées\\\" \\\\ fin\ttab\"\"\"\n"
	if string(out) != want {
		t.Fatalf("got %q, want %q", out, want)
	}
	got, err := TOMLParser{}.Parse(out)
	if err != nil || got["note"] != "Deux\nlignes \"citées\" \\ fin\ttab" {
		t.Fatalf("read back %q, %v", got["note"], err)
	}
}

func TestTOMLEscapesControlCharactersWithFourHexDigits(t *testing.T) {
	template := []byte("a = \"x\"\nb = 'y'\n")
	value := "bell\x07 one\x01 del\x7f"
	out, err := MarshalTOML(template, map[string]string{"a": value, "b": value})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if !strings.Contains(string(out), `a = "bell\u0007 one\u0001 del\u007F"`) {
		t.Fatalf("basic string not escaped with four hex digits:\n%s", out)
	}
	// A literal string cannot hold control characters, so it becomes basic.
	if !strings.Contains(string(out), `b = "bell\u0007 one\u0001 del\u007F"`) {
		t.Fatalf("literal string with control characters not rewritten as basic:\n%s", out)
	}
	got, err := TOMLParser{}.Parse(out)
	if err != nil {
		t.Fatalf("parse output: %v\n%s", err, out)
	}
	if got["a"] != value || got["b"] != value {
		t.Fatalf("read back a=%q b=%q", got["a"], got["b"])
	}
}

func TestMarshalARBKeepsICURichTextReadable(t *testing.T) {
	template := []byte(`{"@@locale": "en", "cta": "Click"}`)
	out, err := MarshalARB(template, template, map[string]string{"cta": "Cliquez <b>{name}</b> & continuez"}, "fr")
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if !strings.Contains(string(out), `"cta": "Cliquez <b>{name}</b> & continuez"`) {
		t.Fatalf("rich text escaped:\n%s", out)
	}
	if !json.Valid(out) {
		t.Fatalf("invalid JSON:\n%s", out)
	}
}

func TestMarshalXCStringsKeepsXcodeLayout(t *testing.T) {
	// Xcode writes "key" : value and keeps its own key order. A write must only
	// change the lines it translates.
	template := []byte(`{
  "sourceLanguage" : "en",
  "strings" : {
    "zeta" : {
      "localizations" : {
        "en" : {
          "stringUnit" : {
            "state" : "translated",
            "value" : "Zeta"
          }
        }
      }
    },
    "alpha" : {
      "localizations" : {
        "en" : {
          "stringUnit" : {
            "state" : "translated",
            "value" : "Alpha <b>&</b>"
          }
        }
      }
    }
  },
  "version" : "1.0"
}
`)
	out, err := MarshalXCStrings(template, template, map[string]string{"zeta": "Zêta <b>&</b>"}, "en", "fr")
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	text := string(out)
	if strings.Contains(text, `": `) {
		t.Fatalf("separator changed from \" : \":\n%s", text)
	}
	if strings.Index(text, `"zeta"`) > strings.Index(text, `"alpha"`) {
		t.Fatalf("key order changed:\n%s", text)
	}
	if strings.Index(text, `"sourceLanguage"`) > strings.Index(text, `"version"`) {
		t.Fatalf("top-level key order changed:\n%s", text)
	}
	if !strings.Contains(text, `"value" : "Zêta <b>&</b>"`) || strings.Contains(text, `\u003c`) {
		t.Fatalf("translation missing or escaped:\n%s", text)
	}
	got, err := ParseXCStringsLocale(out, "fr")
	if err != nil || got["zeta"] != "Zêta <b>&</b>" {
		t.Fatalf("read back %q, %v", got, err)
	}
}

func TestAndroidStringArrays(t *testing.T) {
	template := []byte(`<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="title">Title</string>
    <!-- Weekdays in the picker -->
    <string-array name="days">
        <item>Monday</item>
        <item>Tuesday</item>
    </string-array>
    <string-array name="codes" translatable="false">
        <item>MON</item>
    </string-array>
    <integer name="max">3</integer>
    <bool name="flag">true</bool>
    <color name="accent">#FF0000</color>
    <dimen name="pad">16dp</dimen>
    <integer-array name="sizes"><item>1</item></integer-array>
    <style name="Theme"><item name="android:textColor">#000</item></style>
</resources>
`)
	values, contexts, err := AndroidXMLResourcesParser{}.ParseWithContext(template)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	want := map[string]string{"title": "Title", "days[0]": "Monday", "days[1]": "Tuesday"}
	if !maps.Equal(values, want) {
		t.Fatalf("values = %q, want %q", values, want)
	}
	if contexts["days[1]"] != "Weekdays in the picker" {
		t.Fatalf("array item context = %q", contexts["days[1]"])
	}

	out, err := MarshalAndroidXMLResources(template, map[string]string{"days[0]": "Lundi", "days[1]": "Mardi"})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	wantOut := strings.Replace(strings.Replace(string(template), "<item>Monday</item>", "<item>Lundi</item>", 1), "<item>Tuesday</item>", "<item>Mardi</item>", 1)
	if string(out) != wantOut {
		t.Fatalf("got\n%s\nwant\n%s", out, wantOut)
	}
}

func TestAndroidEscapesQuotesAndReferencesInTranslations(t *testing.T) {
	template := []byte(`<resources>
    <string name="a">Open the app</string>
    <string name="b">Name</string>
    <string name="c">Bold</string>
    <string name="d">Quoted</string>
    <string name="e">Already</string>
</resources>`)
	out, err := MarshalAndroidXMLResources(template, map[string]string{
		// aapt fails the build on a bare apostrophe and drops bare double quotes.
		"a": `Ouvrez l'application "maintenant"`,
		// A leading @ or ? would make the string a resource reference.
		"b": "@nom",
		// Quotes inside a tag are markup, not text.
		"c": `<b class="x">l'été</b>`,
		// Android's own quoting already allows apostrophes inside.
		"d": `"l'été"`,
		// Quotes the translator escaped stay as they are.
		"e": `l\'été \"ok\"`,
	})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	for _, want := range []string{
		`<string name="a">Ouvrez l\'application \"maintenant\"</string>`,
		`<string name="b">\@nom</string>`,
		`<string name="c"><b class="x">l\'été</b></string>`,
		`<string name="d">"l'été"</string>`,
		`<string name="e">l\'été \"ok\"</string>`,
	} {
		if !strings.Contains(string(out), want) {
			t.Errorf("output lacks %s\n%s", want, out)
		}
	}
}

func TestJSONReadsByteOrderMark(t *testing.T) {
	content := append([]byte("\ufeff"), `{"a": {"b": "Hello"}}`...)
	for _, path := range []string{"en.json", "en.jsonc"} {
		got, err := NewDefaultStrategy().Parse(path, content)
		if err != nil {
			t.Fatalf("%s: %v", path, err)
		}
		if got["a.b"] != "Hello" {
			t.Fatalf("%s: got %q", path, got)
		}
	}
	entries, err := NewDefaultStrategy().ParseIngestEntriesWithOptions("en.json", content, "en", "en", ImportOptions{JSON: JSONImportOptions{ContextFields: []string{"note"}}})
	if err != nil || entries["a.b"].Text != "Hello" {
		t.Fatalf("filtered read: %v %v", entries, err)
	}
}

func TestMarshalJSONInTemplateOrderReadsByteOrderMark(t *testing.T) {
	template := append([]byte("\ufeff"), `{"z": "1", "a": "2"}`...)
	out, err := MarshalJSONIndentInTemplateOrder(map[string]any{"a": "x", "z": "y"}, template)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if string(out) != "{\n  \"z\": \"y\",\n  \"a\": \"x\"\n}\n" {
		t.Fatalf("template order lost: %q", out)
	}
}

func TestAppleStringsReadsAndWritesUTF16(t *testing.T) {
	text := "/* Title */\n\"title\" = \"Welcome\";\n\"cta\" = \"Pay\";\n"
	for _, encoding := range []textEncoding{{utf16: true}, {utf16: true, bigEndian: true}, {utf8BOM: true}} {
		template := encoding.encode([]byte(text))
		values, contexts, err := AppleStringsParser{}.ParseWithContext(template)
		if err != nil {
			t.Fatalf("%+v parse: %v", encoding, err)
		}
		if values["title"] != "Welcome" || contexts["title"] != "Title" {
			t.Fatalf("%+v read %q %q", encoding, values, contexts)
		}
		out, err := MarshalAppleStrings(template, map[string]string{"cta": "Payer 🎉"})
		if err != nil {
			t.Fatalf("%+v marshal: %v", encoding, err)
		}
		if !bytes.Equal(out[:2], template[:2]) {
			t.Fatalf("%+v byte order mark not kept: % x", encoding, out[:4])
		}
		decoded, _, err := decodeText(out)
		if err != nil {
			t.Fatalf("%+v decode output: %v", encoding, err)
		}
		if want := strings.Replace(text, `"Pay"`, `"Payer 🎉"`, 1); string(decoded) != want {
			t.Fatalf("%+v got %q, want %q", encoding, decoded, want)
		}
	}
}

func TestDecodeTextRejectsTruncatedUTF16(t *testing.T) {
	if _, _, err := decodeText([]byte{0xFF, 0xFE, 'a', 0, 'b'}); err == nil {
		t.Fatal("expected an error for an odd number of UTF-16 bytes")
	}
}

func TestHTMLCoalescedMarkupRendersUnchanged(t *testing.T) {
	// Plain markup between segments is now gathered into one part; the page
	// must still be written back byte for byte.
	content := generateLargeHTML(20)
	values, err := HTMLParser{}.Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	out, diags := MarshalHTML(content, values)
	if !bytes.Equal(out, content) {
		t.Fatalf("identity write changed the page")
	}
	if len(diags.SourceFallbackKeys) != 0 {
		t.Fatalf("unexpected fallbacks: %v", diags.SourceFallbackKeys)
	}
}

// FuzzHTMLPlaceholderScan holds the hand-written placeholder scanner to the
// pattern it replaced: the same tokens, at the same places.
func FuzzHTMLPlaceholderScan(f *testing.F) {
	token := "\x1eHLHTPH_0123456789AB_7\x1f"
	f.Add("plain text")
	f.Add("a " + token + " b " + token)
	f.Add("\x1eHLHTPH_0123456789ab_7\x1f \x1eHLHTPH_0123456789AB_\x1f \x1e\x1eHLHTPH_0123456789AB_12\x1f")
	f.Add("\x1eHLHTPH_0123456789AB_7" + token + "\x1f")
	f.Fuzz(func(t *testing.T, s string) {
		want := htmlPlaceholderToken.FindAllString(s, -1)
		if got := htmlPlaceholderTokens(s); !slices.Equal(got, want) {
			t.Fatalf("tokens of %q = %q, want %q", s, got, want)
		}
		wantRest := htmlPlaceholderToken.ReplaceAllString(s, "<>")
		if got := replaceHTMLPlaceholderTokens(s, func(string) string { return "<>" }); got != wantRest {
			t.Fatalf("replace in %q = %q, want %q", s, got, wantRest)
		}
	})
}

// FuzzHTMLSpaceHelpers holds the whitespace shortcuts to the patterns they skip.
func FuzzHTMLSpaceHelpers(f *testing.F) {
	for _, seed := range []string{"", " a ", "\t\na  b\r\n", "&nbsp;Hi&zwnj;", "x;", "a&", " x ", "a \u0085", "&#160; ok &NBSP;"} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, s string) {
		if got, want := collapseHTMLSpace(s), htmlInnerSpace.ReplaceAllString(s, " "); got != want {
			t.Fatalf("collapse %q = %q, want %q", s, got, want)
		}
		lead, core, trail := splitSurroundingSpace(s)
		wantLead, wantCore, wantTrail := "", s, ""
		if loc := htmlLeadingLayout.FindStringIndex(wantCore); loc != nil {
			wantLead, wantCore = wantCore[:loc[1]], wantCore[loc[1]:]
		}
		if loc := htmlTrailingLayout.FindStringIndex(wantCore); loc != nil {
			wantCore, wantTrail = wantCore[:loc[0]], wantCore[loc[0]:]
		}
		if lead != wantLead || core != wantCore || trail != wantTrail {
			t.Fatalf("split %q = %q %q %q, want %q %q %q", s, lead, core, trail, wantLead, wantCore, wantTrail)
		}
	})
}

// FuzzLottieWriterAgreesWithReader holds the single-pass Lottie writer to the
// reader: it takes the documents the reader takes, and every string the
// reader keys is the one it rewrites.
func FuzzLottieWriterAgreesWithReader(f *testing.F) {
	f.Add(`{"v":"5.7.4","fr":30,"ip":0,"op":60,"layers":[{"ty":5,"nm":"Title","t":{"d":{"k":[{"s":{"t":"Hello"},"t":0}]}}}]}`)
	f.Add(`{"v":"5","fr":1,"ip":0,"op":1,"layers":[{"t":{"d":{"k":[{"s":{"t":"Late type"}}]}},"ty":5.0}],"assets":[{"id":"c","layers":[{"ty":5,"t":{"d":{"k":[{"s":{"t":"In asset"}},{"s":{"t":" "}}]}}},{"ty":4,"t":{"d":{"k":[{"s":{"t":"Shape"}}]}}}]}]}`)
	f.Add(`{"v":" ","fr":1,"ip":0,"op":1,"layers":[]}`)
	f.Add(`[1]`)
	f.Add(`{"v":"0","fr":0,"ip":0,"op":0,"layers":[`)
	f.Add(`{"v":"5","fr":1,"ip":0,"op":1,"layers":[]} {}`)
	f.Fuzz(func(t *testing.T, doc string) {
		values, _, parseErr := ParseLottie([]byte(doc))
		translated := make(map[string]string, len(values))
		for key, value := range values {
			translated[key] = "«" + value + "»"
		}
		out, marshalErr := MarshalLottie([]byte(doc), translated)
		if (parseErr == nil) != (marshalErr == nil) {
			t.Fatalf("reader error %v, writer error %v", parseErr, marshalErr)
		}
		if parseErr != nil {
			return
		}
		got, _, err := ParseLottie(out)
		if err != nil {
			t.Fatalf("reparse: %v", err)
		}
		if !maps.Equal(got, translated) {
			t.Fatalf("reparsed %q, want %q", got, translated)
		}
	})
}
