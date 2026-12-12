package translationfileparser

import (
	"reflect"
	"strings"
	"testing"
)

func TestStrategyParsesJSON(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("fr.json", []byte(`{"hello":"bonjour","home":{"title":"Accueil"}}`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	if got["hello"] != "bonjour" {
		t.Fatalf("unexpected hello translation: %q", got["hello"])
	}
	if got["home.title"] != "Accueil" {
		t.Fatalf("unexpected home.title translation: %q", got["home.title"])
	}
}

func TestStrategyParsesJSONC(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("fr.jsonc", []byte(`{
  // greeting
  "hello": "bonjour",
  "home": {
    "title": "Accueil", // keep
  },
}`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	if got["hello"] != "bonjour" {
		t.Fatalf("unexpected hello translation: %q", got["hello"])
	}
	if got["home.title"] != "Accueil" {
		t.Fatalf("unexpected home.title translation: %q", got["home.title"])
	}
}

func TestStrategyParsesJSTSLocaleModules(t *testing.T) {
	s := NewDefaultStrategy()

	for _, ext := range JSTSLocaleModuleExts {
		t.Run(ext, func(t *testing.T) {
			got, err := s.Parse("locales/en"+ext, []byte(`export default { hello: "Hello", nested: { cta: "Start now" } };`))
			if err != nil {
				t.Fatalf("parse: %v", err)
			}
			if got["hello"] != "Hello" || got["nested.cta"] != "Start now" {
				t.Fatalf("unexpected entries for %s: %#v", ext, got)
			}
		})
	}
}

func TestStrategyParsesQtLinguistTS(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("translations/app_de.ts", []byte(`<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE TS>
<TS version="2.1" language="de_DE">
<context>
    <name>MainWindow</name>
    <message>
        <source>File</source>
        <translation>Datei</translation>
    </message>
</context>
</TS>`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["MainWindow|File"] != "Datei" {
		t.Fatalf("unexpected Qt Linguist entries: %#v", got)
	}
}

func TestStrategyParsesYAML(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("fr.yaml", []byte("hello: bonjour\nhome:\n  title: Accueil\n"))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	if got["hello"] != "bonjour" {
		t.Fatalf("unexpected hello translation: %q", got["hello"])
	}
	if got["home.title"] != "Accueil" {
		t.Fatalf("unexpected home.title translation: %q", got["home.title"])
	}
}

func TestStrategyParsesYML(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("fr.yml", []byte("hello: bonjour\n"))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["hello"] != "bonjour" {
		t.Fatalf("unexpected hello translation: %q", got["hello"])
	}
}

func TestStrategyParsesARB(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("app_en.arb", []byte(`{
  "@@locale": "en",
  "hello": "Hello {name}",
  "@hello": {
    "description": "Greeting",
    "placeholders": {
      "name": {}
    }
  }
}`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	if got["hello"] != "Hello {name}" {
		t.Fatalf("unexpected hello translation: %q", got["hello"])
	}
	if _, ok := got["@hello"]; ok {
		t.Fatalf("arb metadata keys must not be parsed as translatable entries")
	}
}

func TestStrategyParsesXLIFF12(t *testing.T) {
	s := NewDefaultStrategy()

	content := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2">
  <file source-language="en" target-language="fr" datatype="plaintext" original="messages">
    <body>
      <trans-unit id="hello">
        <source>Hello</source>
        <target>Bonjour</target>
      </trans-unit>
      <trans-unit id="welcome">
        <source>Welcome</source>
      </trans-unit>
    </body>
  </file>
</xliff>`)

	got, err := s.Parse("fr.xlf", content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	if got["hello"] != "Bonjour" {
		t.Fatalf("unexpected hello translation: %q", got["hello"])
	}
	if got["welcome"] != "Welcome" {
		t.Fatalf("unexpected welcome translation fallback: %q", got["welcome"])
	}
}

func TestStrategyParsesXLIFF2(t *testing.T) {
	s := NewDefaultStrategy()

	content := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<xliff version="2.0" srcLang="en" trgLang="fr" xmlns="urn:oasis:names:tc:xliff:document:2.0">
  <file id="f1">
    <unit id="checkout.submit">
      <segment>
        <source>Submit</source>
        <target>Valider</target>
      </segment>
    </unit>
  </file>
</xliff>`)

	got, err := s.Parse("fr.xliff", content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	if got["checkout.submit"] != "Valider" {
		t.Fatalf("unexpected translation: %q", got["checkout.submit"])
	}
}

func TestStrategyResolvesXLIFFAliasesConsistently(t *testing.T) {
	s := NewDefaultStrategy()

	content := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<xliff version="2.0" srcLang="en" trgLang="fr" xmlns="urn:oasis:names:tc:xliff:document:2.0">
  <file id="f1">
    <unit id="checkout.submit">
      <segment>
        <source>Submit</source>
        <target>Valider</target>
      </segment>
    </unit>
  </file>
</xliff>`)

	extensions := []string{".xlf", ".xlif", ".xliff"}
	var baseline map[string]string

	for _, ext := range extensions {
		got, err := s.Parse("fr"+ext, content)
		if err != nil {
			t.Fatalf("parse %s: %v", ext, err)
		}

		if baseline == nil {
			baseline = got
			continue
		}

		if len(got) != len(baseline) {
			t.Fatalf("entry count mismatch for %s: got %d want %d", ext, len(got), len(baseline))
		}

		for key, value := range baseline {
			if got[key] != value {
				t.Fatalf("unexpected value for %s in %s: got %q want %q", key, ext, got[key], value)
			}
		}
	}
}

func TestStrategyParsesAppleStrings(t *testing.T) {
	s := NewDefaultStrategy()

	content := []byte(`"greeting" = "Bonjour";
"rocket" = "\UD83D\UDE80";
`)
	got, err := s.Parse("fr.strings", content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	if got["greeting"] != "Bonjour" {
		t.Fatalf("unexpected greeting translation: %q", got["greeting"])
	}
	if got["rocket"] != "🚀" {
		t.Fatalf("unexpected rocket translation: %q", got["rocket"])
	}
}

func TestStrategyParsesAppleStringsdict(t *testing.T) {
	s := NewDefaultStrategy()

	content := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>items_count</key>
  <dict>
    <key>NSStringLocalizedFormatKey</key>
    <string>%#@items@</string>
    <key>items</key>
    <dict>
      <key>one</key>
      <string>%d item</string>
      <key>other</key>
      <string>%d items</string>
    </dict>
  </dict>
</dict>
</plist>`)

	got, err := s.Parse("fr.stringsdict", content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	if _, ok := got["items_count.NSStringLocalizedFormatKey"]; ok {
		t.Fatalf("metadata key NSStringLocalizedFormatKey must not be parsed as translatable entry")
	}
	if got["items_count.items.one"] != "%d item" {
		t.Fatalf("unexpected one translation: %q", got["items_count.items.one"])
	}
}

func TestStrategyParsesXCStrings(t *testing.T) {
	s := NewDefaultStrategy()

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
        }
      }
    }
  },
  "version": "1.0"
}`)

	got, err := s.Parse("Localizable.xcstrings", content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["hello"] != "Hello" {
		t.Fatalf("unexpected hello translation: %q", got["hello"])
	}
}

func TestStrategyParseWithLocaleReadsXCStringsTargetLocale(t *testing.T) {
	s := NewDefaultStrategy()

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

	got, err := s.ParseWithLocale("Localizable.xcstrings", content, "fr")
	if err != nil {
		t.Fatalf("parse with locale: %v", err)
	}
	if got["hello"] != "Bonjour" {
		t.Fatalf("unexpected hello translation: %q", got["hello"])
	}
}

func TestStrategyParsesCSV(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("fr.csv", []byte(`key,value
hello,bonjour
`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["hello"] != "bonjour" {
		t.Fatalf("unexpected hello translation: %q", got["hello"])
	}
}

func TestStrategyParsesFluent(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("fr.ftl", []byte("hello = Bonjour { $name }\n"))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["hello"] != "Bonjour { $name }" {
		t.Fatalf("unexpected hello translation: %q", got["hello"])
	}
}

func TestStrategyParsesGenericXML(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("fr.xml", []byte(`<locale><group id="home"><string name="title">Bonjour</string></group></locale>`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["home.title"] != "Bonjour" {
		t.Fatalf("unexpected home.title: %q", got["home.title"])
	}
}

func TestStrategyParsesRESW(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("Strings/fr-FR/Resources.resw", []byte(`<?xml version="1.0" encoding="utf-8"?>
<root>
  <data name="AppTitle" xml:space="preserve">
    <value>Contoso</value>
  </data>
  <data name="Welcome.Text" xml:space="preserve">
    <value>Bienvenue</value>
    <comment>Home screen heading</comment>
  </data>
</root>`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["AppTitle"] != "Contoso" {
		t.Fatalf("unexpected AppTitle: %q", got["AppTitle"])
	}
	if got["Welcome.Text"] != "Bienvenue" {
		t.Fatalf("unexpected Welcome.Text: %q", got["Welcome.Text"])
	}
	if _, ok := got["Welcome.Text.comment"]; ok {
		t.Fatalf("comment metadata must not be parsed: %#v", got)
	}
}

func TestStrategyParsesAndroidXMLResourcePath(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("app/src/main/res/values/strings.xml", []byte(`<resources><string name="app_name">Hyperlocalise</string></resources>`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["app_name"] != "Hyperlocalise" {
		t.Fatalf("unexpected app_name: %q", got["app_name"])
	}
}

func TestStrategyParsesJavaProperties(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("messages_fr.properties", []byte(`# Checkout
welcome.message = Bonjour {0}
escaped\ key: Ligne un\nLigne deux
`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["welcome.message"] != "Bonjour {0}" {
		t.Fatalf("unexpected welcome.message translation: %q", got["welcome.message"])
	}
	if got["escaped key"] != "Ligne un\nLigne deux" {
		t.Fatalf("unexpected escaped key translation: %q", got["escaped key"])
	}
}

func TestStrategyParsesINI(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("locales/fr.ini", []byte(`[Home]
welcome=Bienvenue
`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["Home.welcome"] != "Bienvenue" {
		t.Fatalf("unexpected Home.welcome translation: %q", got["Home.welcome"])
	}
}

func TestStrategyParsesSRT(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("en.srt", []byte("1\n00:00:00,000 --> 00:00:01,000\nHello\n"))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["srt.0001"] != "Hello" {
		t.Fatalf("unexpected srt translation: %#v", got)
	}
}

func TestStrategyParsesVTT(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("en.vtt", []byte("WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHello\n"))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["vtt.0001"] != "Hello" {
		t.Fatalf("unexpected vtt translation: %#v", got)
	}
}

func TestStrategyParsesTSV(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("en.tsv", []byte("key\tvalue\nhello\tHello\n"))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["hello"] != "Hello" {
		t.Fatalf("unexpected tsv translation: %#v", got)
	}
}

func TestStrategyParsesTOML(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("en.toml", []byte("hello = \"Hello\"\n"))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["hello"] != "Hello" {
		t.Fatalf("unexpected toml translation: %#v", got)
	}
}

func TestStrategyParsesSBV(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("en.sbv", []byte("0:00:00.000,0:00:01.000\nHello\n"))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["sbv.0001"] != "Hello" {
		t.Fatalf("unexpected sbv translation: %#v", got)
	}
}

func TestStrategyParsesSVG(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("mark.svg", []byte(`<svg><text>Hello</text></svg>`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if got["svg.0001"] != "Hello" {
		t.Fatalf("unexpected svg translation: %#v", got)
	}
}

func TestStrategyRegistersLiquidParser(t *testing.T) {
	s := NewDefaultStrategy()

	parser, ok := s.parsersByExt[".liquid"]
	if !ok {
		t.Fatal("expected .liquid parser registration")
	}
	if _, ok := parser.(LiquidParser); !ok {
		t.Fatalf("unexpected parser type %T", parser)
	}
}

func TestStrategyParsesLiquid(t *testing.T) {
	s := NewDefaultStrategy()

	got, err := s.Parse("sections/header.liquid", []byte(`<p>Hello {{ customer.first_name }}.</p>`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected one extracted entry, got %d", len(got))
	}
	for key, value := range got {
		if !strings.HasPrefix(key, "liquid.") {
			t.Fatalf("expected liquid key, got %q", key)
		}
		if !strings.Contains(value, "Hello") || !strings.Contains(value, "HLLQPH_") {
			t.Fatalf("unexpected extracted value: %q", value)
		}
	}
}

func TestStrategyParseWithContextIncludesFormatJSDescriptions(t *testing.T) {
	s := NewDefaultStrategy()

	messages, contextByKey, err := s.ParseWithContext("fr.json", []byte(`{
  "checkout.submit": {"defaultMessage": "Submit", "description": "Checkout CTA"},
  "home.title": {"defaultMessage": "Home"}
}`))
	if err != nil {
		t.Fatalf("parse with context: %v", err)
	}
	if messages["checkout.submit"] != "Submit" {
		t.Fatalf("unexpected message: %q", messages["checkout.submit"])
	}
	if contextByKey["checkout.submit"] != "Checkout CTA" {
		t.Fatalf("unexpected context: %q", contextByKey["checkout.submit"])
	}
}

func TestStrategyParseIngestEntriesIncludesFormatJSDescriptions(t *testing.T) {
	s := NewDefaultStrategy()

	entries, err := s.ParseIngestEntries("en-US.json", []byte(`{
  "checkout.submit": {"defaultMessage": "Submit", "description": "Checkout CTA"},
  "home.title": {"defaultMessage": "Home"}
}`), "")
	if err != nil {
		t.Fatalf("parse ingest entries: %v", err)
	}
	if !reflect.DeepEqual(entries["checkout.submit"], IngestEntry{Text: "Submit", Context: "Checkout CTA", Position: 1}) {
		t.Fatalf("unexpected checkout.submit ingest entry: %#v", entries["checkout.submit"])
	}
	if !reflect.DeepEqual(entries["home.title"], IngestEntry{Text: "Home", Position: 2}) {
		t.Fatalf("unexpected home.title ingest entry: %#v", entries["home.title"])
	}

	got := EncodeEntriesCommandOutput(entries)["checkout.submit"]
	want := map[string]any{"text": "Submit", "context": "Checkout CTA"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("encoded entry mismatch\n got: %#v\nwant: %#v", got, want)
	}
}

func TestStrategyParseIngestEntriesIncludesJSONCKeyComments(t *testing.T) {
	s := NewDefaultStrategy()

	entries, err := s.ParseIngestEntries("en.jsonc", []byte(`{
  // Greeting used on landing page.
  "hello": "Bonjour"
}`), "")
	if err != nil {
		t.Fatalf("parse ingest entries: %v", err)
	}
	if !reflect.DeepEqual(entries["hello"], IngestEntry{Text: "Bonjour", Context: "Greeting used on landing page.", Position: 1}) {
		t.Fatalf("unexpected hello ingest entry: %#v", entries["hello"])
	}
}

func TestStrategyParseWithContextIncludesJSONCKeyComments(t *testing.T) {
	s := NewDefaultStrategy()

	messages, contextByKey, err := s.ParseWithContext("fr.jsonc", []byte(`{
  // Greeting used on landing page.
  "hello": "Bonjour",
  "home": {
    // Main heading in app shell.
    "title": "Accueil"
  }
}`))
	if err != nil {
		t.Fatalf("parse with context: %v", err)
	}
	if messages["hello"] != "Bonjour" {
		t.Fatalf("unexpected hello message: %q", messages["hello"])
	}
	if contextByKey["hello"] != "Greeting used on landing page." {
		t.Fatalf("unexpected hello context: %q", contextByKey["hello"])
	}
	if contextByKey["home.title"] != "Main heading in app shell." {
		t.Fatalf("unexpected home.title context: %q", contextByKey["home.title"])
	}
}

func TestStrategyParsesMarkdownExtensions(t *testing.T) {
	s := NewDefaultStrategy()

	extensions := []string{".md", ".markdown", ".mdown", ".mkdn", ".mdwn", ".mkd"}
	for _, ext := range extensions {
		t.Run(ext, func(t *testing.T) {
			got, err := s.Parse("file"+ext, []byte("# Hello"))
			if err != nil {
				t.Fatalf("parse %s: %v", ext, err)
			}
			if len(got) == 0 {
				t.Fatalf("expected extracted entries for %s", ext)
			}
		})
	}
}

func TestStrategyParsesHTMLExtensions(t *testing.T) {
	s := NewDefaultStrategy()

	extensions := []string{".html", ".htm"}
	for _, ext := range extensions {
		t.Run(ext, func(t *testing.T) {
			got, err := s.Parse("file"+ext, []byte("<p>Hello</p>"))
			if err != nil {
				t.Fatalf("parse %s: %v", ext, err)
			}
			if len(got) == 0 {
				t.Fatalf("expected extracted entries for %s", ext)
			}
		})
	}
}

func TestStrategyUnsupportedExtension(t *testing.T) {
	s := NewDefaultStrategy()

	_, err := s.Parse("notes.xyz", []byte(""))
	if err == nil {
		t.Fatalf("expected unsupported extension error")
	}
	if !strings.Contains(err.Error(), "unsupported file extension") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestStrategyParsesPO(t *testing.T) {
	s := NewDefaultStrategy()

	content := []byte(`msgid ""
msgstr ""
"Project-Id-Version: test\\n"

msgid "hello"
msgstr "bonjour"

msgid "home.title"
msgstr ""
"Accueil "
"Maison"

msgid "items"
msgid_plural "items"
msgstr[0] "article"
msgstr[1] "articles"
`)

	got, err := s.Parse("fr.po", content)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	if got["hello"] != "bonjour" {
		t.Fatalf("unexpected hello translation: %q", got["hello"])
	}
	if got["home.title"] != "Accueil Maison" {
		t.Fatalf("unexpected home.title translation: %q", got["home.title"])
	}
	if got["items||one"] != "article" || got["items||other"] != "articles" {
		t.Fatalf("unexpected plural translations: %+v", got)
	}
	if len(got) != 4 {
		t.Fatalf("unexpected parsed entry count: got %d want 4 (%+v)", len(got), got)
	}
}

func TestStrategyParsesPOInvalidInputReturnsError(t *testing.T) {
	s := NewDefaultStrategy()

	content := []byte(`msgid hello
msgstr "bonjour"
`)

	_, err := s.Parse("fr.po", content)
	if err == nil {
		t.Fatalf("expected parse error for malformed po input")
	}
	if !strings.Contains(err.Error(), "parse msgid") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestStrategyParseWithContextMarkdown(t *testing.T) {
	s := NewDefaultStrategy()
	md := []byte("# Hello\n\nThis is a [link](https://example.com).\n")
	messages, ctx, err := s.ParseWithContext("en/page.md", md)
	if err != nil {
		t.Fatalf("parse with context: %v", err)
	}
	if len(messages) == 0 {
		t.Fatal("expected markdown segments")
	}
	if len(ctx) != len(messages) {
		t.Fatalf("context keys = %d, messages = %d", len(ctx), len(messages))
	}
	for k, v := range ctx {
		if v == "" {
			t.Fatalf("empty context for key %q", k)
		}
		if !strings.Contains(v, "Markdown translatable segment") {
			t.Fatalf("expected markdown segment header in context for %q", k)
		}
		if !strings.Contains(v, "HLMDPH") {
			t.Fatalf("expected placeholder preservation hint for %q", k)
		}
	}
}

func TestStrategyParseWithContextMDX(t *testing.T) {
	s := NewDefaultStrategy()
	content := []byte("---\ntitle: X\n---\n\nHello from MDX.\n")
	_, ctx, err := s.ParseWithContext("en/page.mdx", content)
	if err != nil {
		t.Fatalf("parse with context: %v", err)
	}
	for _, v := range ctx {
		if !strings.Contains(v, "MDX translatable segment") {
			t.Fatalf("expected MDX header, got %q", v)
		}
	}
}

func TestStrategyParseWithContextMarkdownIncludesAdjacentHints(t *testing.T) {
	s := NewDefaultStrategy()
	content := []byte("---\ntitle: X\n---\n\nIntro line.\n\n## Section\n\nMiddle segment.\n\nFooter line.\n")
	_, ctx, err := s.ParseWithContext("en/guide.md", content)
	if err != nil {
		t.Fatalf("parse with context: %v", err)
	}
	found := false
	for _, v := range ctx {
		if strings.Contains(v, "Adjacent source before") || strings.Contains(v, "Adjacent source after") {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("expected adjacent literal hints in at least one segment context, got %#v", ctx)
	}
}

func TestStrategyParseIngestEntriesKeepsDeveloperContext(t *testing.T) {
	s := NewDefaultStrategy()

	t.Run("resx comments", func(t *testing.T) {
		entries, err := s.ParseIngestEntries("Resources.resx", []byte(`<?xml version="1.0" encoding="utf-8"?>
<root>
  <data name="home.title" xml:space="preserve">
    <value>Welcome home</value>
    <comment>Main heading</comment>
  </data>
</root>`), "")
		if err != nil {
			t.Fatalf("parse ingest entries: %v", err)
		}
		if !reflect.DeepEqual(entries["home.title"], IngestEntry{Text: "Welcome home", Context: "Main heading"}) {
			t.Fatalf("unexpected home.title ingest entry: %#v", entries["home.title"])
		}
	})

	t.Run("xliff notes", func(t *testing.T) {
		entries, err := s.ParseIngestEntries("en.xliff", []byte(`<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2">
  <file source-language="en">
    <body>
      <trans-unit id="hello">
        <source>Hello</source>
        <note>Login greeting</note>
      </trans-unit>
    </body>
  </file>
</xliff>`), "")
		if err != nil {
			t.Fatalf("parse ingest entries: %v", err)
		}
		if !reflect.DeepEqual(entries["hello"], IngestEntry{Text: "Hello", Context: "Login greeting", Position: 1}) {
			t.Fatalf("unexpected hello ingest entry: %#v", entries["hello"])
		}
	})

	t.Run("android comments", func(t *testing.T) {
		entries, err := s.ParseIngestEntries("res/values/strings.xml", []byte(`<resources>
  <!-- Login greeting -->
  <string name="hello">Hello</string>
</resources>`), "")
		if err != nil {
			t.Fatalf("parse ingest entries: %v", err)
		}
		if !reflect.DeepEqual(entries["hello"], IngestEntry{Text: "Hello", Context: "Login greeting"}) {
			t.Fatalf("unexpected hello ingest entry: %#v", entries["hello"])
		}
	})

	t.Run("yaml comments", func(t *testing.T) {
		entries, err := s.ParseIngestEntries("en.yml", []byte("# Login greeting\nhello: Hello\n"), "")
		if err != nil {
			t.Fatalf("parse ingest entries: %v", err)
		}
		if !reflect.DeepEqual(entries["hello"], IngestEntry{Text: "Hello", Context: "Login greeting"}) {
			t.Fatalf("unexpected hello ingest entry: %#v", entries["hello"])
		}
	})

	t.Run("apple strings comments", func(t *testing.T) {
		entries, err := s.ParseIngestEntries("Localizable.strings", []byte(`/* Login greeting */
"hello" = "Hello";
`), "")
		if err != nil {
			t.Fatalf("parse ingest entries: %v", err)
		}
		if !reflect.DeepEqual(entries["hello"], IngestEntry{Text: "Hello", Context: "Login greeting", Position: 1}) {
			t.Fatalf("unexpected hello ingest entry: %#v", entries["hello"])
		}
	})

	t.Run("markdown structural context", func(t *testing.T) {
		content := []byte("# Hello\n")
		_, parseCtx, err := s.ParseWithContext("en/page.md", content)
		if err != nil {
			t.Fatalf("parse with context: %v", err)
		}
		entries, err := s.ParseIngestEntries("en/page.md", content, "")
		if err != nil {
			t.Fatalf("parse ingest entries: %v", err)
		}
		if len(parseCtx) == 0 {
			t.Fatalf("expected markdown parse context")
		}
		for key, context := range parseCtx {
			if entries[key].Context != context {
				t.Fatalf("ingest dropped markdown context for %q: %#v", key, entries[key])
			}
		}
	})
}

func TestJSONParserSkipsNonStringScalars(t *testing.T) {
	got, err := (JSONParser{}).Parse([]byte(`{"count":1,"enabled":true,"note":null,"title":"Hello"}`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if len(got) != 1 || got["title"] != "Hello" {
		t.Fatalf("expected only the string entry, got %v", got)
	}
}
