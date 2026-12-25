package translationfileparser

import (
	"encoding/json"
	"errors"
	"slices"
	"sort"
	"strings"
	"testing"
)

type targetFromSourceCase struct {
	name   string
	path   string
	source string
	// translate maps a source string to its translation.
	translate map[string]string
	// gone lists source strings the target must no longer hold. Formats that keep the
	// source text beside the translation leave it empty.
	gone []string
	// keeps lists structure the target must still hold.
	keeps []string
}

var targetFromSourceCases = []targetFromSourceCase{
	{
		name:      "arb",
		path:      "lib/l10n/app_en.arb",
		source:    "{\n  \"@@locale\": \"en\",\n  \"title\": \"Hello\",\n  \"@title\": {\n    \"description\": \"Page title\"\n  },\n  \"cta\": \"Buy now\"\n}\n",
		translate: map[string]string{"Hello": "Hallo", "Buy now": "Jetzt kaufen"},
		gone:      []string{"\"Hello\"", "\"Buy now\""},
		keeps:     []string{"\"@@locale\": \"de\"", "\"description\": \"Page title\""},
	},
	{
		name:      "markdown",
		path:      "docs/guide.md",
		source:    "---\ntitle: Getting started\n---\n\n# Welcome\n\nRead the [guide](https://example.com) first.\n",
		translate: map[string]string{"Getting started": "Erste Schritte", "Welcome": "Willkommen"},
		gone:      []string{"Getting started", "# Welcome"},
		keeps:     []string{"title:", "# Willkommen", "https://example.com"},
	},
	{
		name:      "mdx",
		path:      "docs/guide.mdx",
		source:    "import { Note } from \"./note\";\n\n# Welcome\n\n<Note>Save often.</Note>\n",
		translate: map[string]string{"Welcome": "Willkommen"},
		gone:      []string{"# Welcome"},
		keeps:     []string{"import { Note } from \"./note\";", "<Note>"},
	},
	{
		name:      "asciidoc",
		path:      "docs/guide.adoc",
		source:    "= Welcome\n\nRead the guide first.\n",
		translate: map[string]string{"Welcome": "Willkommen", "Read the guide first.": "Lies zuerst die Anleitung."},
		gone:      []string{"= Welcome", "Read the guide first."},
		keeps:     []string{"= Willkommen"},
	},
	{
		name:      "yaml",
		path:      "locales/en.yml",
		source:    "home:\n  title: Hello\n  cta: Buy now\n",
		translate: map[string]string{"Hello": "Hallo", "Buy now": "Jetzt kaufen"},
		gone:      []string{"Hello", "Buy now"},
		keeps:     []string{"home:", "title:", "cta:"},
	},
	{
		name: "xliff",
		path: "messages.xlf",
		source: `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
  <file source-language="en" datatype="plaintext" original="messages">
    <body>
      <trans-unit id="greeting">
        <source>Hello</source>
      </trans-unit>
    </body>
  </file>
</xliff>
`,
		translate: map[string]string{"Hello": "Hallo"},
		keeps:     []string{"<source>Hello</source>", `id="greeting"`},
	},
	{
		name:      "po",
		path:      "messages.po",
		source:    "msgid \"\"\nmsgstr \"\"\n\"Content-Type: text/plain; charset=UTF-8\\n\"\n\nmsgid \"Hello\"\nmsgstr \"\"\n",
		translate: map[string]string{"Hello": "Hallo"},
		keeps:     []string{`msgid "Hello"`},
	},
	{
		name:      "liquid",
		path:      "sections/hero.liquid",
		source:    "<h1>Hello there</h1>\n{% if customer %}<p>Welcome back</p>{% endif %}\n",
		translate: map[string]string{"Hello there": "Hallo zusammen", "Welcome back": "Willkommen zurück"},
		gone:      []string{"Hello there", "Welcome back"},
		keeps:     []string{"{% if customer %}", "{% endif %}"},
	},
	{
		name:      "apple strings",
		path:      "Localizable.strings",
		source:    "/* Greeting */\n\"greeting\" = \"Hello\";\n",
		translate: map[string]string{"Hello": "Hallo"},
		gone:      []string{"Hello"},
		keeps:     []string{"/* Greeting */", `"greeting" =`},
	},
	{
		name: "apple stringsdict",
		path: "Localizable.stringsdict",
		source: `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>files_count</key>
  <dict>
    <key>NSStringLocalizedFormatKey</key>
    <string>%#@files@</string>
    <key>files</key>
    <dict>
      <key>one</key>
      <string>%d file</string>
      <key>other</key>
      <string>%d files</string>
    </dict>
  </dict>
</dict>
</plist>
`,
		translate: map[string]string{"%d file": "%d Datei", "%d files": "%d Dateien"},
		gone:      []string{"%d file<", "%d files<"},
		keeps:     []string{"%#@files@", "<key>one</key>"},
	},
	{
		name:      "xcstrings",
		path:      "Localizable.xcstrings",
		source:    "{\n  \"sourceLanguage\" : \"en\",\n  \"strings\" : {\n    \"greeting\" : {\n      \"localizations\" : {\n        \"en\" : {\n          \"stringUnit\" : {\n            \"state\" : \"translated\",\n            \"value\" : \"Hello\"\n          }\n        }\n      }\n    }\n  },\n  \"version\" : \"1.0\"\n}\n",
		translate: map[string]string{"Hello": "Hallo"},
		keeps:     []string{`"Hello"`, `"de"`},
	},
	{
		name:      "csv key and value",
		path:      "messages.csv",
		source:    "key,value\ngreeting,\"Hello, world!\"\nfarewell,Goodbye\n",
		translate: map[string]string{"Hello, world!": "Hallo, Welt!", "Goodbye": "Auf Wiedersehen"},
		gone:      []string{"Hello, world!", "Goodbye"},
		keeps:     []string{"key,value", "greeting,", "farewell,"},
	},
	{
		name:      "csv locale columns",
		path:      "catalog.csv",
		source:    "key,en,de\ngreeting,Hello,\nfarewell,Goodbye,\n",
		translate: map[string]string{"Hello": "Hallo", "Goodbye": "Auf Wiedersehen"},
		// The target locale's own column; the source column is kept.
		keeps: []string{"key,en,de", "greeting,Hello,Hallo", "farewell,Goodbye,Auf Wiedersehen"},
	},
	{
		name:      "tsv",
		path:      "messages.tsv",
		source:    "key\tvalue\ngreeting\tHello\n",
		translate: map[string]string{"Hello": "Hallo"},
		gone:      []string{"Hello"},
		keeps:     []string{"key\tvalue", "greeting\tHallo"},
	},
	{
		name:      "toml",
		path:      "messages.toml",
		source:    "# Home page\n[home]\ntitle = \"Hello\"\n",
		translate: map[string]string{"Hello": "Hallo"},
		gone:      []string{"Hello"},
		keeps:     []string{"# Home page", "[home]", "title ="},
	},
	{
		name:      "ini",
		path:      "messages.ini",
		source:    "; Home page\n[home]\ntitle=Hello\n",
		translate: map[string]string{"Hello": "Hallo"},
		gone:      []string{"Hello"},
		keeps:     []string{"; Home page", "[home]"},
	},
	{
		name:      "java properties",
		path:      "messages.properties",
		source:    "# Home page\nhome.title=Hello\n",
		translate: map[string]string{"Hello": "Hallo"},
		gone:      []string{"Hello"},
		keeps:     []string{"# Home page", "home.title="},
	},
	{
		name:      "php array",
		path:      "lang/en/messages.php",
		source:    "<?php\n\nreturn [\n    'greeting' => 'Hello',\n];\n",
		translate: map[string]string{"Hello": "Hallo"},
		gone:      []string{"Hello"},
		keeps:     []string{"<?php", "'greeting' =>"},
	},
	{
		name:      "fluent",
		path:      "messages.ftl",
		source:    "# Home page\ngreeting = Hello\n",
		translate: map[string]string{"Hello": "Hallo"},
		gone:      []string{"Hello"},
		keeps:     []string{"# Home page", "greeting ="},
	},
	{
		name:      "android xml",
		path:      "app/src/main/res/values/strings.xml",
		source:    "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<resources>\n    <string name=\"greeting\">Hello</string>\n</resources>\n",
		translate: map[string]string{"Hello": "Hallo"},
		gone:      []string{"Hello"},
		keeps:     []string{"<resources>", `<string name="greeting">`},
	},
	{
		name:      "generic xml",
		path:      "locale.xml",
		source:    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<locale code=\"en-US\">\n  <message key=\"checkout.cta\">Checkout now</message>\n</locale>\n",
		translate: map[string]string{"Checkout now": "Jetzt bezahlen"},
		gone:      []string{"Checkout now"},
		keeps:     []string{`<message key="checkout.cta">`},
	},
	{
		name:      "resx",
		path:      "Resources.resx",
		source:    "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<root>\n  <data name=\"home.title\" xml:space=\"preserve\">\n    <value>Welcome home</value>\n    <comment>Main heading</comment>\n  </data>\n</root>\n",
		translate: map[string]string{"Welcome home": "Willkommen zu Hause"},
		gone:      []string{"Welcome home"},
		keeps:     []string{`<data name="home.title"`, "<comment>Main heading</comment>"},
	},
	{
		name:      "resw",
		path:      "Resources.resw",
		source:    "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<root>\n  <data name=\"home.title\" xml:space=\"preserve\">\n    <value>Welcome home</value>\n  </data>\n</root>\n",
		translate: map[string]string{"Welcome home": "Willkommen zu Hause"},
		gone:      []string{"Welcome home"},
		keeps:     []string{`<data name="home.title"`},
	},
	{
		name:      "svg",
		path:      "banner.svg",
		source:    "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 100 20\">\n  <text x=\"0\" y=\"15\">Hello</text>\n</svg>\n",
		translate: map[string]string{"Hello": "Hallo"},
		gone:      []string{"Hello"},
		keeps:     []string{`viewBox="0 0 100 20"`, `<text x="0" y="15">`},
	},
	{
		name:      "qt linguist",
		path:      "app_en.ts",
		source:    "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!DOCTYPE TS>\n<TS version=\"2.1\" language=\"en\">\n<context>\n    <name>Main</name>\n    <message>\n        <source>Hello</source>\n        <translation type=\"unfinished\"></translation>\n    </message>\n</context>\n</TS>\n",
		translate: map[string]string{"Hello": "Hallo"},
		keeps:     []string{"<source>Hello</source>", "<translation>Hallo</translation>", "<name>Main</name>"},
	},
	{
		name:      "nested json",
		path:      "locales/en.json",
		source:    "{\n  \"advertise\": {\n    \"mc_otc_ad_about\": \"About this ad\",\n    \"count\": 3\n  }\n}\n",
		translate: map[string]string{"About this ad": "Über diese Anzeige"},
		gone:      []string{"About this ad"},
		keeps:     []string{`"advertise": {`, `"mc_otc_ad_about":`, `"count": 3`},
	},
	{
		name:      "jsonc",
		path:      "locales/en.jsonc",
		source:    "{\n  // Page title\n  \"home\": {\n    \"title\": \"Hello\",\n  },\n}\n",
		translate: map[string]string{"Hello": "Hallo"},
		gone:      []string{"Hello"},
		keeps:     []string{`"home": {`, `"title":`},
	},
	{
		name:      "typescript locale module",
		path:      "locales/en.ts",
		source:    "export default {\n  greeting: \"Hello\",\n};\n",
		translate: map[string]string{"Hello": "Hallo"},
		gone:      []string{"Hello"},
		keeps:     []string{"export default {", "greeting:"},
	},
	{
		name:      "javascript locale module",
		path:      "locales/en.js",
		source:    "module.exports = {\n  greeting: \"Hello\",\n};\n",
		translate: map[string]string{"Hello": "Hallo"},
		gone:      []string{"Hello"},
		keeps:     []string{"module.exports = {", "greeting:"},
	},
}

func TestMarshalTargetFromSourceKeepsTheSourceFormat(t *testing.T) {
	for _, tc := range targetFromSourceCases {
		t.Run(tc.name, func(t *testing.T) {
			values := translatedValuesForSource(t, tc.path, tc.source, tc.translate)

			out, err := MarshalTargetFromSource(tc.path, []byte(tc.source), values, "en", "de")
			if err != nil {
				t.Fatalf("marshal target: %v", err)
			}

			rendered := string(out)
			for _, translation := range tc.translate {
				if !strings.Contains(rendered, translation) {
					t.Errorf("target is missing translation %q:\n%s", translation, rendered)
				}
			}
			for _, source := range tc.gone {
				if strings.Contains(rendered, source) {
					t.Errorf("target still holds source text %q:\n%s", source, rendered)
				}
			}
			for _, structure := range tc.keeps {
				if !strings.Contains(rendered, structure) {
					t.Errorf("target lost %q:\n%s", structure, rendered)
				}
			}
		})
	}
}

func TestMarshalTargetFromSourceLeavesUntranslatedKeysAsTheSourceHasThem(t *testing.T) {
	for _, tc := range targetFromSourceCases {
		t.Run(tc.name, func(t *testing.T) {
			withTranslations, err := MarshalTargetFromSource(tc.path, []byte(tc.source), translatedValuesForSource(t, tc.path, tc.source, tc.translate), "en", "de")
			if err != nil {
				t.Fatalf("marshal target: %v", err)
			}
			withoutTranslations, err := MarshalTargetFromSource(tc.path, []byte(tc.source), map[string]string{}, "en", "de")
			if err != nil {
				t.Fatalf("marshal target without values: %v", err)
			}

			rendered := string(withoutTranslations)
			for source, translation := range tc.translate {
				if strings.Contains(rendered, translation) {
					t.Errorf("target holds %q without a value for it:\n%s", translation, rendered)
				}
				if !strings.Contains(rendered, source) {
					t.Errorf("target lost untranslated source text %q:\n%s", source, rendered)
				}
			}
			if string(withTranslations) == rendered {
				t.Errorf("translations made no difference to the target:\n%s", rendered)
			}
		})
	}
}

// Every file type the default strategy parses is either written by MarshalTargetFromSource
// or listed here with the writer that covers it instead.
func TestMarshalTargetFromSourceCoversEveryParsedFileType(t *testing.T) {
	writtenElsewhere := map[string]string{
		".lottie": "MarshalDotLottie",
		".docx":   "MarshalDOCX",
		".pptx":   "MarshalPPTX",
		".xlsx":   "MarshalXLSX",
		".pdf":    "MarshalPDF, which also reports text that overflows its box",
		".txt":    "MarshalPlainText",
		".html":   "MarshalHTML, through the document download",
		".htm":    "MarshalHTML, through the document download",
		".srt":    "MarshalSubtitles, through the subtitle download",
		".vtt":    "MarshalSubtitles, through the subtitle download",
		".sbv":    "MarshalSubtitles, through the subtitle download",
	}
	// bilingual_document_test.go covers these: they leave an untranslated segment empty, where
	// targetFromSourceCases expects its source text.
	bilingual := []string{".sdlxliff", ".mqxliff", ".mqxlz"}

	covered := map[string]struct{}{}
	for _, tc := range targetFromSourceCases {
		covered[strings.ToLower(tc.path[strings.LastIndex(tc.path, "."):])] = struct{}{}
	}

	extensions := make([]string, 0, len(NewDefaultStrategy().parsersByExt))
	for ext := range NewDefaultStrategy().parsersByExt {
		extensions = append(extensions, ext)
	}
	sort.Strings(extensions)

	for _, ext := range extensions {
		_, err := MarshalTargetFromSource("file"+ext, nil, nil, "en", "de")
		unsupported := errors.Is(err, ErrTargetFormatUnsupported)
		if _, elsewhere := writtenElsewhere[ext]; elsewhere {
			if !unsupported {
				t.Errorf("%s is listed as written elsewhere but MarshalTargetFromSource accepts it", ext)
			}
			continue
		}
		if unsupported {
			t.Errorf("%s is parsed but MarshalTargetFromSource cannot write it", ext)
		}
		if _, ok := covered[ext]; !ok && !slices.Contains(bilingual, ext) && !sharesWriterWithCoveredExtension(ext) {
			t.Errorf("%s has no case in targetFromSourceCases", ext)
		}
	}
}

// Extensions that reach the same writer as an extension with its own case.
func sharesWriterWithCoveredExtension(ext string) bool {
	switch ext {
	case ".yaml", ".pot", ".xlif", ".xliff", ".markdown", ".mdown", ".mkdn", ".mdwn", ".mkd",
		".asciidoc", ".asc", ".jsx", ".mjs", ".cjs", ".tsx", ".mts", ".cts":
		return true
	default:
		return false
	}
}

func TestMarshalTargetFromSourceRejectsUnknownFileTypes(t *testing.T) {
	_, err := MarshalTargetFromSource("notes.bin", []byte("Hello"), map[string]string{"a": "b"}, "en", "de")
	if !errors.Is(err, ErrTargetFormatUnsupported) {
		t.Fatalf("want ErrTargetFormatUnsupported, got %v", err)
	}
}

// translatedValuesForSource keys translations the way ingest stores them: read by the
// ingest parser, with keys trimmed.
func TestMarshalTargetFromSourceWritesThePOHeaderForTheTargetLocale(t *testing.T) {
	source := "msgid \"\"\nmsgstr \"\"\n\"Language: en\\n\"\n\"Plural-Forms: nplurals=2; plural=(n != 1);\\n\"\n\nmsgid \"one file\"\nmsgid_plural \"%d files\"\nmsgstr[0] \"\"\nmsgstr[1] \"\"\n"
	values := map[string]string{"one file||one": "jeden plik", "one file||other": "%d plików"}

	out, err := MarshalTargetFromSource("messages.pot", []byte(source), values, "en", "pl-PL")
	if err != nil {
		t.Fatalf("marshal target: %v", err)
	}

	rendered := string(out)
	for _, want := range []string{"Language: pl_PL", "nplurals=4", "msgstr[3]", "jeden plik"} {
		if !strings.Contains(rendered, want) {
			t.Errorf("target is missing %q:\n%s", want, rendered)
		}
	}
}

func TestMarshalTargetFromSourceRejectsALiquidFileItCannotRead(t *testing.T) {
	_, err := MarshalTargetFromSource("page.liquid", []byte("<p>{{ product.title</p>"), map[string]string{"a": "b"}, "en", "fr")
	if err == nil {
		t.Fatal("want an error for an unreadable Liquid file, not the source back")
	}
}

func TestMarshalTargetFromSourceKeepsTheFilesOwnSourceLanguage(t *testing.T) {
	xcstrings := `{"sourceLanguage":"en","strings":{"files":{"localizations":{"en":{"variations":{"plural":{"one":{"stringUnit":{"state":"translated","value":"%d file"}},"other":{"stringUnit":{"state":"translated","value":"%d files"}}}}}}}},"version":"1.0"}`
	entries, err := NewDefaultStrategy().ParseIngestEntriesWithSourceLocale("Localizable.xcstrings", []byte(xcstrings), "en-US", "en-US")
	if err != nil {
		t.Fatalf("parse source: %v", err)
	}
	values := map[string]string{}
	for key := range entries {
		values[key] = "%d Datei(en)"
	}

	out, err := MarshalTargetFromSource("Localizable.xcstrings", []byte(xcstrings), values, "en-US", "de")
	if err != nil {
		t.Fatalf("marshal xcstrings with a differently spelled project locale: %v", err)
	}
	if !strings.Contains(string(out), "%d Datei(en)") {
		t.Fatalf("got:\n%s", out)
	}

	xliff := `<xliff version="1.2"><file source-language="en" datatype="plaintext" original="a"><body><trans-unit id="a"><source>Hello</source></trans-unit></body></file></xliff>`
	out, err = MarshalTargetFromSource("messages.xlf", []byte(xliff), map[string]string{"a": "Hallo"}, "en-US", "de")
	if err != nil {
		t.Fatalf("marshal xliff: %v", err)
	}
	if !strings.Contains(string(out), `source-language="en"`) || !strings.Contains(string(out), `target-language="de"`) {
		t.Fatalf("got:\n%s", out)
	}

	qt := `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE TS>
<TS version="2.1" sourcelanguage="en_GB"><context><name>Main</name><message><source>Hello</source><translation type="unfinished"></translation></message></context></TS>`
	entries, err = NewDefaultStrategy().ParseIngestEntriesWithSourceLocale("app_en.ts", []byte(qt), "en", "en")
	if err != nil {
		t.Fatalf("parse qt: %v", err)
	}
	values = map[string]string{}
	for key := range entries {
		values[key] = "Hallo"
	}
	out, err = MarshalTargetFromSource("app_en.ts", []byte(qt), values, "en", "de")
	if err != nil {
		t.Fatalf("marshal qt: %v", err)
	}
	if !strings.Contains(string(out), `sourcelanguage="en_GB"`) || !strings.Contains(string(out), "Hallo") {
		t.Fatalf("got:\n%s", out)
	}
}

// Ingest reads a file under its base name, so the download names it the same way.
func TestMarshalTargetFromSourceWritesABareStringsXMLAsAndroid(t *testing.T) {
	source := "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<resources>\n  <string name=\"greeting\">Hello</string>\n</resources>\n"
	values := translatedValuesForSource(t, "strings.xml", source, map[string]string{"Hello": "Bonjour"})

	out, err := MarshalTargetFromSource("strings.xml", []byte(source), values, "en", "fr")
	if err != nil {
		t.Fatalf("marshal target: %v", err)
	}
	if !strings.Contains(string(out), `<string name="greeting">Bonjour</string>`) {
		t.Fatalf("got:\n%s", out)
	}
}

func TestMarshalTargetFromSourceFindsKeysTrimmedAtIngest(t *testing.T) {
	source := "msgid \"Usage: foo\\n\"\nmsgstr \"\"\n"

	out, err := MarshalTargetFromSource("messages.po", []byte(source), map[string]string{"Usage: foo": "Utilisation : foo\n"}, "en", "fr")
	if err != nil {
		t.Fatalf("marshal target: %v", err)
	}

	if !strings.Contains(string(out), `msgstr "Utilisation : foo\n"`) {
		t.Fatalf("translation of a trimmed key was not written:\n%s", out)
	}
}

func TestMarshalTargetFromSourceCountsValuesWithNoKey(t *testing.T) {
	// Keys in the shape an older CLI stored for context and plural entries.
	source := "msgctxt \"menu\"\nmsgid \"Open\"\nmsgstr \"\"\n\nmsgid \"Save\"\nmsgstr \"\"\n"

	out, unmatched, err := MarshalTargetFromSourceCountingUnmatched("messages.po", []byte(source), map[string]string{"Open": "Ouvrir", "Save": "Enregistrer"}, "en", "fr")
	if err != nil {
		t.Fatalf("marshal target: %v", err)
	}
	if unmatched != 1 || !strings.Contains(string(out), `msgstr "Enregistrer"`) {
		t.Fatalf("unmatched = %d, got:\n%s", unmatched, out)
	}
}

func TestMarshalTargetFromSourceKeepsTrimmedKeysToTheirOwnString(t *testing.T) {
	source := "export default {\n  'a': 'A',\n  'a ': 'A2',\n  ' b ': 'B',\n};\n"

	out, err := MarshalTargetFromSource("locales/en.js", []byte(source), map[string]string{"a": "TA", "b ": "TB"}, "en", "de")
	if err != nil {
		t.Fatalf("marshal target: %v", err)
	}

	rendered := string(out)
	for _, want := range []string{"'a': 'TA'", "'a ': 'A2'", "' b ': 'TB'"} {
		if !strings.Contains(rendered, want) {
			t.Errorf("target is missing %q:\n%s", want, rendered)
		}
	}
}

func TestMarshalTargetFromSourceWritesTheColumnIngestRead(t *testing.T) {
	tests := []struct {
		name, source, want string
	}{
		{
			name:   "value column with a comment column",
			source: "key,value,comment\ngreeting,Hello,On the home page\n",
			want:   "key,value,comment\ngreeting,Bonjour,On the home page\n",
		},
		{
			name:   "text column beside a notes column",
			source: "key,text,description\ngreeting,Hello,Home page\n",
			want:   "key,text,description\ngreeting,Bonjour,Home page\n",
		},
		{
			name:   "columns named by locale with none for the target",
			source: "key,en,de\ngreeting,Hello,Hallo\n",
			want:   "key,en,de\ngreeting,Bonjour,Hallo\n",
		},
		{
			name:   "key column named like a locale",
			source: "id,value\ngreeting,Halo\n",
			want:   "id,value\ngreeting,Bonjour\n",
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			ingested, err := NewDefaultStrategy().Parse("catalog.csv", []byte(tc.source))
			if err != nil || len(ingested) != 1 {
				t.Fatalf("ingest read %v, %v", ingested, err)
			}
			out, err := MarshalTargetFromSource("catalog.csv", []byte(tc.source), map[string]string{"greeting": "Bonjour"}, "en", "fr-FR")
			if err != nil {
				t.Fatalf("marshal target: %v", err)
			}
			if string(out) != tc.want || strings.Contains(string(out), ingested["greeting"]) {
				t.Fatalf("got:\n%s\nwant:\n%s", out, tc.want)
			}
		})
	}
}

func TestMarshalTargetFromSourceIgnoresKeysTheSourceDoesNotHave(t *testing.T) {
	out, err := MarshalTargetFromSource("messages.toml", []byte("title = \"Hello\"\n"), map[string]string{"title": "Hallo", "removed.key": "Stale"}, "en", "de")
	if err != nil {
		t.Fatalf("marshal target: %v", err)
	}

	if strings.Contains(string(out), "Stale") || !strings.Contains(string(out), "Hallo") {
		t.Fatalf("got:\n%s", out)
	}
}

func translatedValuesForSource(t *testing.T, path, source string, translate map[string]string) map[string]string {
	t.Helper()
	ingested, err := NewDefaultStrategy().ParseIngestEntriesWithSourceLocale(path, []byte(source), "en", "en")
	if err != nil {
		t.Fatalf("parse source: %v", err)
	}
	entries := make(map[string]string, len(ingested))
	for key, entry := range ingested {
		entries[strings.TrimSpace(key)] = entry.Text
	}
	values := map[string]string{}
	for key, text := range entries {
		if translation, ok := translate[text]; ok {
			values[key] = translation
			continue
		}
		// A gettext entry is keyed by its source string and starts with no text.
		if translation, ok := translate[key]; ok {
			values[key] = translation
		}
	}
	if len(values) != len(translate) {
		t.Fatalf("source strings %v did not all match a parsed entry: %#v", translate, entries)
	}
	return values
}

func TestMarshalTargetFromSourceKeepsNestedJSONKeyOrderAndValues(t *testing.T) {
	source := `{
  "zeta": "Last",
  "advertise": {
    "mc_otc_ad_about": "About this ad",
    "enabled": true,
    "limit": 3,
    "tags": ["one", "two"],
    "empty": null
  },
  "alpha": "First"
}
`
	values := map[string]string{
		"advertise.mc_otc_ad_about": "Über diese Anzeige",
		"advertise.tags[1]":         "zwei",
		"alpha":                     "Erste",
	}

	out, unmatched, err := MarshalTargetFromSourceCountingUnmatched("locales/en.json", []byte(source), values, "en", "de")
	if err != nil {
		t.Fatalf("marshal target: %v", err)
	}
	if unmatched != 0 {
		t.Fatalf("unmatched = %d, want 0", unmatched)
	}
	want := `{
  "zeta": "Last",
  "advertise": {
    "mc_otc_ad_about": "Über diese Anzeige",
    "enabled": true,
    "limit": 3,
    "tags": [
      "one",
      "zwei"
    ],
    "empty": null
  },
  "alpha": "Erste"
}
`
	if string(out) != want {
		t.Fatalf("target:\n%s\nwant:\n%s", out, want)
	}
}

func TestMarshalTargetFromSourceKeepsFlatDottedJSONKeysFlat(t *testing.T) {
	source := "{\n  \"advertise.mc_otc_ad_about\": \"About this ad\",\n  \"advertise.title\": \"Ads\"\n}\n"
	values := map[string]string{"advertise.mc_otc_ad_about": "Über diese Anzeige"}

	out, unmatched, err := MarshalTargetFromSourceCountingUnmatched("en.json", []byte(source), values, "en", "de")
	if err != nil {
		t.Fatalf("marshal target: %v", err)
	}
	if unmatched != 0 {
		t.Fatalf("unmatched = %d, want 0", unmatched)
	}
	want := "{\n  \"advertise.mc_otc_ad_about\": \"Über diese Anzeige\",\n  \"advertise.title\": \"Ads\"\n}\n"
	if string(out) != want {
		t.Fatalf("target:\n%s\nwant:\n%s", out, want)
	}
}

func TestMarshalTargetFromSourceWritesFormatJSMessages(t *testing.T) {
	source := `{"home.title":{"defaultMessage":"Hello","description":"Heading"}}`
	out, unmatched, err := MarshalTargetFromSourceCountingUnmatched("en.json", []byte(source), map[string]string{"home.title": "Hallo"}, "en", "de")
	if err != nil {
		t.Fatalf("marshal target: %v", err)
	}
	if unmatched != 0 {
		t.Fatalf("unmatched = %d, want 0", unmatched)
	}
	rendered := string(out)
	for _, want := range []string{`"defaultMessage": "Hallo"`, `"description": "Heading"`} {
		if !strings.Contains(rendered, want) {
			t.Errorf("target is missing %s:\n%s", want, rendered)
		}
	}
}

func TestMarshalTargetFromSourceWritesLottieInJSONAsLottie(t *testing.T) {
	source := `{"v":"5.7.4","fr":30,"ip":0,"op":60,"w":100,"h":100,"layers":[{"ty":5,"nm":"Title","t":{"d":{"k":[{"s":{"t":"Hello","s":12},"t":0}]}}}]}`
	values := translatedValuesForSource(t, "animation.json", source, map[string]string{"Hello": "Hallo"})
	if len(values) == 0 {
		t.Fatalf("ingest read no text from the Lottie animation")
	}

	out, unmatched, err := MarshalTargetFromSourceCountingUnmatched("animation.json", []byte(source), values, "en", "de")
	if err != nil {
		t.Fatalf("marshal target: %v", err)
	}
	if unmatched != 0 {
		t.Fatalf("unmatched = %d, want 0", unmatched)
	}
	if !strings.Contains(string(out), `"Hallo"`) || strings.Contains(string(out), `"Hello"`) {
		t.Fatalf("target does not hold the translation:\n%s", out)
	}
	if !IsLottieJSON(out) {
		t.Fatalf("target is no longer a Lottie animation:\n%s", out)
	}
}

func TestMarshalTargetFromSourceWritesTheTargetLocaleColumn(t *testing.T) {
	tests := []struct {
		name, source, target, want string
	}{
		{
			name:   "language column",
			source: "key,en,fr,de\ngreeting,Hello,,\n",
			target: "fr-FR",
			want:   "key,en,fr,de\ngreeting,Hello,Bonjour,\n",
		},
		{
			name:   "region column over the language one",
			source: "key,en,fr,fr_CA\ngreeting,Hello,,\n",
			target: "fr-CA",
			want:   "key,en,fr,fr_CA\ngreeting,Hello,,Bonjour\n",
		},
		{
			name:   "column spelled in another case",
			source: "key,EN,FR\ngreeting,Hello,\n",
			target: "fr",
			want:   "key,EN,FR\ngreeting,Hello,Bonjour\n",
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			out, err := MarshalTargetFromSource("catalog.csv", []byte(tc.source), map[string]string{"greeting": "Bonjour"}, "en", tc.target)
			if err != nil {
				t.Fatalf("marshal target: %v", err)
			}
			if string(out) != tc.want {
				t.Fatalf("got:\n%s\nwant:\n%s", out, tc.want)
			}
		})
	}
	tsv, err := MarshalTargetFromSource("catalog.tsv", []byte("key\ten\tar\ngreeting\tHello\t\n"), map[string]string{"greeting": "مرحبا"}, "en", "ar")
	if err != nil {
		t.Fatalf("marshal tsv: %v", err)
	}
	if want := "key\ten\tar\ngreeting\tHello\tمرحبا\n"; string(tsv) != want {
		t.Fatalf("got:\n%s\nwant:\n%s", tsv, want)
	}
}

func TestMarshalTargetFromSourceWritesTheRailsRootKeyForTheTargetLocale(t *testing.T) {
	tests := []struct {
		name, source, sourceLocale, target, want string
	}{
		{
			name:         "root named for the source locale",
			source:       "en:\n  home:\n    title: Hello\n",
			sourceLocale: "en",
			target:       "fr",
			want:         "fr:\n  home:\n    title: Bonjour\n",
		},
		{
			name:         "root named for the source language",
			source:       "en:\n  home:\n    title: Hello\n",
			sourceLocale: "en-US",
			target:       "pt-BR",
			want:         "pt-BR:\n  home:\n    title: Bonjour\n",
		},
		{
			name:         "underscore spelling",
			source:       "en_US:\n  home:\n    title: Hello\n",
			sourceLocale: "en-US",
			target:       "ar-SA",
			want:         "ar_SA:\n  home:\n    title: Bonjour\n",
		},
		{
			name:         "a root that is not a locale",
			source:       "home:\n  title: Hello\n",
			sourceLocale: "en",
			target:       "fr",
			want:         "home:\n  title: Bonjour\n",
		},
		{
			name:         "several top-level keys",
			source:       "en:\n  title: Hello\nmeta:\n  version: v1\n",
			sourceLocale: "en",
			target:       "fr",
			want:         "en:\n  title: Bonjour\nmeta:\n  version: v1\n",
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			values := translatedValuesForSource(t, "config/locales/en.yml", tc.source, map[string]string{"Hello": "Bonjour"})
			out, err := MarshalTargetFromSource("config/locales/en.yml", []byte(tc.source), values, tc.sourceLocale, tc.target)
			if err != nil {
				t.Fatalf("marshal target: %v", err)
			}
			if string(out) != tc.want {
				t.Fatalf("got:\n%s\nwant:\n%s", out, tc.want)
			}
		})
	}
}

func TestMarshalTargetFromSourceWithOptionsSkipsUntranslatedNestedJSON(t *testing.T) {
	source := []byte(`{"home":{"title":"Hello","cta":"Buy"},"footer":{"note":"Bye"},"count":3}`)
	values := map[string]string{"home.title": "Hallo"}
	content, unmatched, err := MarshalTargetFromSourceWithOptions("en.json", source, values, "en", "de", TargetFromSourceOptions{SkipUntranslated: true})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if unmatched != 0 {
		t.Fatalf("unmatched = %d, want 0", unmatched)
	}
	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode: %v", err)
	}
	home, ok := payload["home"].(map[string]any)
	if !ok || home["title"] != "Hallo" {
		t.Fatalf("home = %#v", payload["home"])
	}
	if _, ok := home["cta"]; ok {
		t.Fatalf("untranslated home.cta kept: %s", content)
	}
	if _, ok := payload["footer"]; ok {
		t.Fatalf("empty footer kept: %s", content)
	}
	if payload["count"] != float64(3) {
		t.Fatalf("non-string value lost: %s", content)
	}
}

func TestMarshalTargetFromSourceWithOptionsSkipsUntranslatedFlatDottedJSON(t *testing.T) {
	source := []byte(`{"home.title":"Hello","home.cta":"Buy"}`)
	values := map[string]string{"home.title": "Hallo"}
	content, _, err := MarshalTargetFromSourceWithOptions("en.json", source, values, "en", "de", TargetFromSourceOptions{SkipUntranslated: true})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if len(payload) != 1 || payload["home.title"] != "Hallo" {
		t.Fatalf("payload = %s", content)
	}
}

func TestMarshalTargetFromSourceWithOptionsKeepsTrimmedKeyMatch(t *testing.T) {
	source := []byte(`{"greeting ":"Hello","other":"Other"}`)
	values := map[string]string{"greeting": "Hallo"}
	content, _, err := MarshalTargetFromSourceWithOptions("en.json", source, values, "en", "de", TargetFromSourceOptions{SkipUntranslated: true})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if len(payload) != 1 || payload["greeting "] != "Hallo" {
		t.Fatalf("payload = %s", content)
	}
}

func TestMarshalTargetFromSourceWithOptionsSkipsUntranslatedRailsYAML(t *testing.T) {
	source := []byte("en:\n  home:\n    title: Hello\n    cta: Buy\n  footer:\n    note: Bye\n")
	values := map[string]string{"en.home.title": "Hallo"}
	content, _, err := MarshalTargetFromSourceWithOptions("config/locales/en.yml", source, values, "en", "de", TargetFromSourceOptions{SkipUntranslated: true})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	got := string(content)
	want := "de:\n  home:\n    title: Hallo\n"
	if got != want {
		t.Fatalf("content = %q, want %q", got, want)
	}
}

func TestMarshalTargetFromSourceWithOptionsSkipsUntranslatedYAML(t *testing.T) {
	source := []byte("title: Hello\ncta: Buy\n")
	values := map[string]string{"cta": "Kaufen"}
	content, _, err := MarshalTargetFromSourceWithOptions("strings.yaml", source, values, "en", "de", TargetFromSourceOptions{SkipUntranslated: true})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if got := string(content); got != "cta: Kaufen\n" {
		t.Fatalf("content = %q", got)
	}
}

func TestMarshalTargetFromSourceWithOptionsWithoutSkipKeepsSource(t *testing.T) {
	source := []byte(`{"title":"Hello","cta":"Buy"}`)
	values := map[string]string{"title": "Hallo"}
	withOptions, _, err := MarshalTargetFromSourceWithOptions("en.json", source, values, "en", "de", TargetFromSourceOptions{})
	if err != nil {
		t.Fatalf("marshal with options: %v", err)
	}
	plain, err := MarshalTargetFromSource("en.json", source, values, "en", "de")
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if string(withOptions) != string(plain) || !strings.Contains(string(plain), `"cta": "Buy"`) {
		t.Fatalf("with options = %s, plain = %s", withOptions, plain)
	}
}

func TestMarshalTargetFromSourceWithOptionsSkipUntranslatedUnsupported(t *testing.T) {
	source := []byte("\"title\" = \"Hello\";\n")
	_, _, err := MarshalTargetFromSourceWithOptions("en.lproj/Localizable.strings", source, map[string]string{"title": "Hallo"}, "en", "de", TargetFromSourceOptions{SkipUntranslated: true})
	if !errors.Is(err, ErrSkipUntranslatedUnsupported) {
		t.Fatalf("err = %v, want ErrSkipUntranslatedUnsupported", err)
	}
}
