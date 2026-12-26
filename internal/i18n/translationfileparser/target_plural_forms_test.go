package translationfileparser

import (
	"strings"
	"testing"
)

func TestMarshalTargetFromSourceAddsAndroidPluralFormsTheTargetUses(t *testing.T) {
	source := []byte(`<?xml version="1.0" encoding="utf-8"?>
<resources>
    <plurals name="files">
        <item quantity="one">%d file</item>
        <item quantity="other">%d files</item>
    </plurals>
</resources>
`)
	values := map[string]string{
		"files.one":   "%d plik",
		"files.few":   "%d pliki",
		"files.many":  "%d plików",
		"files.other": "%d pliku",
		"files.two":   "not a Polish form",
	}
	got, err := MarshalTargetFromSource("res/values/strings.xml", source, values, "en", "pl")
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	want := `        <item quantity="other">%d pliku</item>
        <item quantity="few">%d pliki</item>
        <item quantity="many">%d plików</item>
    </plurals>`
	if !strings.Contains(string(got), want) {
		t.Fatalf("missing Polish forms:\n%s", got)
	}
	if strings.Contains(string(got), "not a Polish form") {
		t.Fatalf("wrote a form Polish does not use:\n%s", got)
	}
	parsed, err := (AndroidXMLResourcesParser{}).Parse(got)
	if err != nil {
		t.Fatalf("output does not parse: %v", err)
	}
	if parsed["files.few"] != "%d pliki" {
		t.Fatalf("files.few = %q", parsed["files.few"])
	}
}

func TestMarshalTargetFromSourceAddsStringsdictPluralFormsTheTargetUses(t *testing.T) {
	source := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
	<key>files</key>
	<dict>
		<key>NSStringLocalizedFormatKey</key>
		<string>%#@count@</string>
		<key>count</key>
		<dict>
			<key>NSStringFormatSpecTypeKey</key>
			<string>NSStringPluralRuleType</string>
			<key>NSStringFormatValueTypeKey</key>
			<string>d</string>
			<key>one</key>
			<string>%d file</string>
			<key>other</key>
			<string>%d files</string>
		</dict>
	</dict>
</dict>
</plist>
`)
	values := map[string]string{
		"files.count.one":   "%d файл",
		"files.count.few":   "%d файла",
		"files.count.many":  "%d файлов",
		"files.count.other": "%d файла",
	}
	got, err := MarshalTargetFromSource("en.lproj/Localizable.stringsdict", source, values, "en", "ru")
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	parsed, err := (AppleStringsdictParser{}).Parse(got)
	if err != nil {
		t.Fatalf("output does not parse: %v\n%s", err, got)
	}
	for key, want := range values {
		if parsed[key] != want {
			t.Fatalf("%s = %q, want %q\n%s", key, parsed[key], want, got)
		}
	}
	if !strings.Contains(string(got), "\t\t\t<key>few</key>\n\t\t\t<string>%d файла</string>") {
		t.Fatalf("few form not written with the file's indentation:\n%s", got)
	}
}

func TestMarshalTargetFromSourceWritesPOPluralFormsTheTargetUses(t *testing.T) {
	source := []byte(`msgid ""
msgstr ""
"Language: en\n"
"Plural-Forms: nplurals=2; plural=(n != 1);\n"

msgid "%d file"
msgid_plural "%d files"
msgstr[0] "%d file"
msgstr[1] "%d files"
`)
	values := map[string]string{
		"%d file||one":   "%d plik",
		"%d file||few":   "%d pliki",
		"%d file||many":  "%d plików",
		"%d file||other": "%d pliku",
	}
	got, err := MarshalTargetFromSource("messages.po", source, values, "en", "pl")
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	for _, want := range []string{`msgstr[0] "%d plik"`, `msgstr[1] "%d pliki"`, `msgstr[2] "%d plików"`, `msgstr[3] "%d pliku"`} {
		if !strings.Contains(string(got), want) {
			t.Fatalf("missing %s:\n%s", want, got)
		}
	}
}

func TestMarshalTargetFromSourceAddsYAMLPluralFormsTheTargetUses(t *testing.T) {
	source := `en:
  files:
    # Shown in the file list
    one: "%{count} file"
    other: "%{count} files"
  size:
    other: Other
    small: Small
`
	values := map[string]string{
		"en.files.one":   "%{count} plik",
		"en.files.few":   "%{count} pliki",
		"en.files.many":  "%{count} plików",
		"en.files.other": "%{count} pliku",
		"en.size.other":  "Inny",
		"en.size.few":    "stale",
	}
	want := `pl:
  files:
    # Shown in the file list
    one: "%{count} plik"
    few: "%{count} pliki"
    many: "%{count} plików"
    other: "%{count} pliku"
  size:
    other: Inny
    small: Small
`
	got, err := MarshalTargetFromSource("config/locales/en.yml", []byte(source), values, "en-US", "pl")
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if string(got) != want {
		t.Fatalf("got:\n%s\nwant:\n%s", got, want)
	}

	// French has no few: a stale one is left out.
	got, err = MarshalTargetFromSource("config/locales/en.yml", []byte(source), map[string]string{"en.files.few": "x"}, "en-US", "fr")
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if strings.Contains(string(got), "few") {
		t.Fatalf("few written for French:\n%s", got)
	}

	got, _, err = MarshalTargetFromSourceWithOptions("en.yml", []byte(source), map[string]string{"en.files.few": "%{count} pliki"}, "en-US", "pl", TargetFromSourceOptions{SkipUntranslated: true})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if want := "pl:\n  files:\n    few: \"%{count} pliki\"\n"; string(got) != want {
		t.Fatalf("got:\n%s\nwant:\n%s", got, want)
	}
}

func TestSplitPluralFormKey(t *testing.T) {
	cases := map[string][2]string{
		"items.few":        {"items.", "few"},
		"ctx||msgid||many": {"ctx||msgid||", "many"},
		"a.b||one":         {"a.b||", "one"},
	}
	for key, want := range cases {
		base, category, ok := splitPluralFormKey(key)
		if !ok || base != want[0] || category != want[1] {
			t.Fatalf("splitPluralFormKey(%q) = %q, %q, %v", key, base, category, ok)
		}
	}
	for _, key := range []string{"items.other", "items.title", "plain"} {
		if _, _, ok := splitPluralFormKey(key); ok {
			t.Fatalf("splitPluralFormKey(%q) matched", key)
		}
	}
}

func TestParseIngestEntriesMarksPluralForms(t *testing.T) {
	cases := []struct {
		name    string
		path    string
		content string
		want    map[string]PluralForm
		plain   []string
	}{
		{
			name: "android",
			path: "res/values/strings.xml",
			content: `<resources>
    <string name="title.one">Not a plural</string>
    <plurals name="files"><item quantity="one">%d file</item><item quantity="other">%d files</item></plurals>
</resources>`,
			want: map[string]PluralForm{
				"files.one":   {Base: "files.", Category: "one"},
				"files.other": {Base: "files.", Category: "other"},
			},
			plain: []string{"title.one"},
		},
		{
			name: "po",
			path: "messages.po",
			content: `msgid ""
msgstr ""
"Plural-Forms: nplurals=2; plural=(n != 1);\n"

msgctxt "x"
msgid "one"
msgstr "one"

msgid "%d file"
msgid_plural "%d files"
msgstr[0] "%d file"
msgstr[1] "%d files"
`,
			want: map[string]PluralForm{
				"%d file||one":   {Base: "%d file||", Category: "one"},
				"%d file||other": {Base: "%d file||", Category: "other"},
			},
			plain: []string{"x||one"},
		},
		{
			name: "stringsdict",
			path: "Localizable.stringsdict",
			content: `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>files</key><dict>
<key>NSStringLocalizedFormatKey</key><string>%#@count@</string>
<key>count</key><dict>
<key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string>
<key>NSStringFormatValueTypeKey</key><string>d</string>
<key>one</key><string>%d file</string>
<key>other</key><string>%d files</string>
</dict></dict></dict></plist>`,
			want: map[string]PluralForm{
				"files.count.one":   {Base: "files.count.", Category: "one"},
				"files.count.other": {Base: "files.count.", Category: "other"},
			},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			entries, err := NewDefaultStrategy().ParseIngestEntriesWithOptions(tc.path, []byte(tc.content), "en", "en", ImportOptions{})
			if err != nil {
				t.Fatalf("parse: %v", err)
			}
			for key, want := range tc.want {
				entry, ok := entries[key]
				if !ok || entry.Plural == nil || *entry.Plural != want {
					t.Fatalf("%s: plural = %+v, want %+v (entries %v)", key, entry.Plural, want, entries)
				}
			}
			for _, key := range tc.plain {
				if entry, ok := entries[key]; !ok || entry.Plural != nil {
					t.Fatalf("%s should be a plain entry: %+v", key, entry)
				}
			}
			out := EncodeEntriesCommandOutput(entries)
			for key, want := range tc.want {
				record, ok := out[key].(map[string]any)
				if !ok {
					t.Fatalf("%s encoded as %T", key, out[key])
				}
				plural, _ := record["plural"].(map[string]string)
				if plural["base"] != want.Base || plural["category"] != want.Category {
					t.Fatalf("%s encoded plural = %v", key, record["plural"])
				}
			}
		})
	}
}
