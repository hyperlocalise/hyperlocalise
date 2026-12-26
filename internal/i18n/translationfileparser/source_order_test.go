package translationfileparser

import (
	"reflect"
	"strings"
	"testing"
)

func TestXLIFFIngestSkipsUnitsMarkedTranslateNo(t *testing.T) {
	content := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
  <file source-language="en" datatype="plaintext" original="app">
    <body>
      <trans-unit id="brand" translate="no"><source>Hyperlocalise</source></trans-unit>
      <group id="legal" translate="no">
        <trans-unit id="legal.name"><source>Hyperlocalise Pty Ltd</source></trans-unit>
        <trans-unit id="legal.notice" translate="yes"><source>All rights reserved</source></trans-unit>
      </group>
      <trans-unit id="title" maxwidth="20" size-unit="char"><source>Welcome</source></trans-unit>
      <trans-unit id="banner" maxwidth="320" size-unit="pixel"><source>Banner</source></trans-unit>
    </body>
  </file>
</xliff>`)

	entries, err := NewDefaultStrategy().ParseIngestEntries("app.xlf", content, "")
	if err != nil {
		t.Fatalf("parse ingest entries: %v", err)
	}
	want := map[string]IngestEntry{
		"legal.notice": {Text: "All rights reserved", Position: 1},
		"title":        {Text: "Welcome", MaxLength: 20, Position: 2},
		"banner":       {Text: "Banner", Position: 3},
	}
	if !reflect.DeepEqual(entries, want) {
		t.Fatalf("entries mismatch\n got: %#v\nwant: %#v", entries, want)
	}

	values, err := (XLIFFParser{}).Parse(content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if _, ok := values["brand"]; ok {
		t.Fatalf("a translate=\"no\" unit must not be read: %#v", values)
	}
}

func TestXLIFFMarshalLeavesTranslateNoUnitsAlone(t *testing.T) {
	template := []byte(`<xliff version="1.2"><file source-language="en"><body><trans-unit id="brand" translate="no"><source>Acme</source></trans-unit><trans-unit id="hi"><source>Hi</source></trans-unit></body></file></xliff>`)
	out, err := MarshalXLIFF(template, map[string]string{"brand": "Acme FR", "hi": "Salut"}, "en", "fr")
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	got := string(out)
	if want := `<trans-unit id="brand" translate="no"><source>Acme</source></trans-unit>`; !containsText(got, want) {
		t.Fatalf("translate=\"no\" unit changed:\n%s", got)
	}
	if !containsText(got, "Salut") {
		t.Fatalf("translatable unit not written:\n%s", got)
	}
}

func TestXCStringsIngestSkipsShouldTranslateFalse(t *testing.T) {
	content := []byte(`{
  "sourceLanguage": "en",
  "strings": {
    "Acme": {"shouldTranslate": false},
    "Hello": {"localizations": {"en": {"stringUnit": {"state": "translated", "value": "Hello"}}}}
  },
  "version": "1.0"
}`)
	entries, err := NewDefaultStrategy().ParseIngestEntries("Localizable.xcstrings", content, "")
	if err != nil {
		t.Fatalf("parse ingest entries: %v", err)
	}
	if _, ok := entries["Acme"]; ok {
		t.Fatalf("a shouldTranslate:false string must not be ingested: %#v", entries)
	}
	if entries["Hello"].Text != "Hello" {
		t.Fatalf("translatable string missing: %#v", entries)
	}
}

func TestIngestEntriesKeepFileOrder(t *testing.T) {
	strategy := NewDefaultStrategy()
	cases := map[string]struct {
		path    string
		content string
		want    []string
	}{
		"json": {
			path:    "en.json",
			content: `{"zeta": "Z", "alpha": {"b": "B", "a": "A"}, "list": ["x", "y"], "count": 3}`,
			want:    []string{"zeta", "alpha.b", "alpha.a", "list[0]", "list[1]"},
		},
		"formatjs": {
			path:    "en.json",
			content: `{"z.title": {"defaultMessage": "Z"}, "a.title": {"defaultMessage": "A"}}`,
			want:    []string{"z.title", "a.title"},
		},
		"jsonc": {
			path:    "en.jsonc",
			content: "{\n  // later\n  \"b\": \"B\",\n  \"a\": \"A\"\n}",
			want:    []string{"b", "a"},
		},
		"apple strings": {
			path:    "Localizable.strings",
			content: "\"b\" = \"B\";\n\"a\" = \"A\";\n",
			want:    []string{"b", "a"},
		},
		"markdown": {
			path:    "doc.md",
			content: "# Title\n\nFirst.\n\nSecond.\n\nThird.\n\nFourth.\n\nFifth.\n\nSixth.\n\nSeventh.\n\nEighth.\n\nNinth.\n\nTenth.\n\nEleventh.\n",
		},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			entries, err := strategy.ParseIngestEntries(tc.path, []byte(tc.content), "")
			if err != nil {
				t.Fatalf("parse ingest entries: %v", err)
			}
			got := entriesInFileOrder(entries)
			if len(got) != len(entries) {
				t.Fatalf("every entry should have a position: %v of %d", got, len(entries))
			}
			if tc.want != nil && !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("order mismatch\n got: %v\nwant: %v", got, tc.want)
			}
			if tc.want == nil {
				for index, key := range got {
					if want := index + 1; entries[key].Position != want {
						t.Fatalf("%s at %d has position %d", key, index, entries[key].Position)
					}
				}
				if entries[got[len(got)-1]].Text != "Eleventh." {
					t.Fatalf("last block should be the last paragraph, got %q", entries[got[len(got)-1]].Text)
				}
			}
		})
	}
}

func TestEncodeEntriesCommandOutputListsFileOrder(t *testing.T) {
	out := EncodeEntriesCommandOutput(map[string]IngestEntry{
		"b":    {Text: "B", Position: 1},
		"a":    {Text: "A", Position: 2},
		"none": {Text: "N"},
	})
	if out["b"] != "B" || out["none"] != "N" {
		t.Fatalf("entries without other metadata should stay plain strings: %#v", out)
	}
	if !reflect.DeepEqual(out[EntriesOrderMetaKey], []string{"b", "a"}) {
		t.Fatalf("unexpected order: %#v", out[EntriesOrderMetaKey])
	}

	plain := EncodeEntriesCommandOutput(map[string]IngestEntry{"a": {Text: "A"}})
	if _, ok := plain[EntriesOrderMetaKey]; ok {
		t.Fatalf("no order without positions: %#v", plain)
	}
}

func containsText(s, sub string) bool {
	return strings.Contains(s, sub)
}
