package translationfileparser

import (
	"encoding/xml"
	"maps"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// These tests hold every file format to the same contract:
//
//   - identity: writing the values a file was read with back into it reads back the
//     same values, and for text formats leaves the bytes as they were;
//   - translation: writing translations full of characters each format must escape
//     (quotes, backslashes, markup, ampersands, percent signs, placeholders, accents,
//     emoji and, where the format can hold one, a line break) reads back exactly
//     those translations;
//   - idempotence: writing the same translations a second time, into the output of
//     the first write, changes nothing.
//
// A format joins by adding a roundTripFormat. Each sample should be a small but
// realistic file, with the constructs translators' files actually contain.

// roundTripInline is translation text with the characters writers most often get
// wrong, on one line.
const roundTripInline = `Say "hi" & 'bye' <now> 100% \ {name} ü € 🎉`

// roundTripMultiline is translation text that crosses a line break and holds a tab.
const roundTripMultiline = "First line\nsecond\tline"

type roundTripFormat struct {
	name string
	path string
	// sample builds the file. A function, so binary formats can build theirs.
	sample func(t *testing.T) []byte
	// parse reads the file as a target file, keyed as ingest keys it.
	parse func(content []byte) (map[string]string, error)
	// marshal writes values into template.
	marshal func(template []byte, values map[string]string) ([]byte, error)
	// translate turns a source value into the translation the test writes. Nil
	// appends roundTripInline, and adds roundTripMultiline when multiline is set.
	translate func(key, value string) string
	// multiline is set for formats whose values can hold a line break.
	multiline bool
	// binary formats are zip packages, whose bytes need not match on identity.
	binary bool
	// identityRewrites is set for formats whose writer normalises the file, or
	// fills an empty target with the source text it was read with, so identity
	// is only checked on the values read back, not on the bytes.
	identityRewrites bool
	// prunesUnlisted is set for writers that drop entries values does not list
	// (ARB writes the target catalog from values alone).
	prunesUnlisted bool
	// contentKeyed is set for formats whose keys hash the text, so a translated
	// file reads back under new keys; values are then compared in file order.
	contentKeyed bool
}

func textSample(content string) func(*testing.T) []byte {
	return func(*testing.T) []byte { return []byte(content) }
}

func strategyParse(path string) func([]byte) (map[string]string, error) {
	strategy := NewDefaultStrategy()
	return func(content []byte) (map[string]string, error) {
		return strategy.Parse(path, content)
	}
}

func withoutDiagnostics[D any](marshal func([]byte, map[string]string) ([]byte, D)) func([]byte, map[string]string) ([]byte, error) {
	return func(template []byte, values map[string]string) ([]byte, error) {
		content, _ := marshal(template, values)
		return content, nil
	}
}

// appendText is translate for document formats: a value may hold placeholder
// tokens for inline markup, which must survive in place, so the test only adds
// text after them.
func appendText(suffix string) func(string, string) string {
	return func(_ string, value string) string {
		return value + suffix
	}
}

func roundTripFormats() []roundTripFormat {
	return []roundTripFormat{
		{
			name: "yaml",
			path: "en.yaml",
			sample: textSample(`# Product strings
home:
  title: Welcome home
  subtitle: "Quoted: value"
checkout:
  cta: 'Pay now'
  note: |
    Line one
    Line two
`),
			parse:     strategyParse("en.yaml"),
			marshal:   MarshalYAML,
			multiline: true,
		},
		{
			name: "xliff 1.2",
			path: "messages.xlf",
			sample: textSample(`<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
  <file source-language="en" target-language="fr" datatype="plaintext" original="app">
    <body>
      <trans-unit id="greeting">
        <source>Hello</source>
        <note>Shown on the home page</note>
      </trans-unit>
      <trans-unit id="farewell">
        <source>Goodbye &amp; thanks</source>
        <target>Au revoir</target>
      </trans-unit>
    </body>
  </file>
</xliff>
`),
			parse: strategyParse("messages.xlf"),
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalXLIFF(template, values, "en", "fr")
			},
			translate:        appendText(" " + xmlEscapeForTest(roundTripInline+" "+roundTripMultiline)),
			identityRewrites: true,
		},
		{
			name: "xliff 2.0",
			path: "messages.xliff",
			sample: textSample(`<?xml version="1.0" encoding="UTF-8"?>
<xliff version="2.0" xmlns="urn:oasis:names:tc:xliff:document:2.0" srcLang="en" trgLang="fr">
  <file id="f1">
    <unit id="greeting">
      <segment>
        <source>Hello</source>
      </segment>
    </unit>
    <unit id="farewell">
      <segment>
        <source>Goodbye</source>
        <target>Au revoir</target>
      </segment>
    </unit>
  </file>
</xliff>
`),
			parse: strategyParse("messages.xliff"),
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalXLIFF(template, values, "en", "fr")
			},
			translate:        appendText(" " + xmlEscapeForTest(roundTripInline+" "+roundTripMultiline)),
			identityRewrites: true,
		},
		{
			name: "gettext po",
			path: "fr.po",
			sample: textSample(`msgid ""
msgstr ""
"Language: fr\n"
"Content-Type: text/plain; charset=UTF-8\n"
"Plural-Forms: nplurals=2; plural=(n > 1);\n"

#. Home page title
#: src/home.ts:10
msgid "Welcome"
msgstr ""

msgctxt "button"
msgid "Open"
msgstr "Ouvrir"

msgid "Line \"quoted\" and \\ backslash"
msgstr ""
`),
			parse: strategyParse("fr.po"),
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalPOFileForLocale(template, values, "fr")
			},
			multiline:        true,
			identityRewrites: true,
		},
		{
			name: "apple strings",
			path: "Localizable.strings",
			sample: textSample(`/* Home screen title */
"home.title" = "Welcome";

/* Has an escaped quote */
"home.quote" = "Say \"hi\"";
"home.newline" = "One\nTwo";
`),
			parse:     strategyParse("Localizable.strings"),
			marshal:   MarshalAppleStrings,
			multiline: true,
		},
		{
			name: "apple stringsdict",
			path: "Localizable.stringsdict",
			sample: textSample(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>items_count</key>
  <dict>
    <key>NSStringLocalizedFormatKey</key>
    <string>%#@items@</string>
    <key>items</key>
    <dict>
      <key>NSStringFormatSpecTypeKey</key>
      <string>NSStringPluralRuleType</string>
      <key>NSStringFormatValueTypeKey</key>
      <string>d</string>
      <key>one</key>
      <string>%d item</string>
      <key>other</key>
      <string>%d items</string>
    </dict>
  </dict>
</dict>
</plist>
`),
			parse:     strategyParse("Localizable.stringsdict"),
			marshal:   MarshalAppleStringsdict,
			multiline: true,
		},
		{
			name: "xcstrings",
			path: "Localizable.xcstrings",
			sample: textSample(`{
  "sourceLanguage" : "en",
  "strings" : {
    "greeting" : {
      "comment" : "Home greeting",
      "localizations" : {
        "en" : { "stringUnit" : { "state" : "translated", "value" : "Hello" } }
      }
    },
    "farewell" : {
      "localizations" : {
        "en" : { "stringUnit" : { "state" : "translated", "value" : "Goodbye" } },
        "fr" : { "stringUnit" : { "state" : "translated", "value" : "Au revoir" } }
      }
    }
  },
  "version" : "1.0"
}
`),
			parse: func(content []byte) (map[string]string, error) {
				return ParseXCStringsLocale(content, "fr")
			},
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalXCStrings(template, template, values, "en", "fr")
			},
			multiline:        true,
			identityRewrites: true,
		},
		{
			name: "arb",
			path: "app_en.arb",
			sample: textSample(`{
  "@@locale": "en",
  "greeting": "Hello {name}",
  "@greeting": {
    "description": "Greets the user",
    "placeholders": { "name": { "type": "String" } }
  },
  "farewell": "Goodbye"
}
`),
			parse: strategyParse("app_en.arb"),
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalARB(template, template, values, "fr")
			},
			multiline:        true,
			identityRewrites: true,
			prunesUnlisted:   true,
		},
		{
			name:   "csv",
			path:   "strings.csv",
			sample: textSample("key,value,context\nhome.title,Welcome,Title\nhome.quote,\"Say \"\"hi\"\", ok\",\ncheckout.cta,Pay now,Button\n"),
			parse:  strategyParse("strings.csv"),
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalCSV(template, values, CSVParser{})
			},
			multiline: true,
		},
		{
			name:   "tsv",
			path:   "strings.tsv",
			sample: textSample("key\tvalue\nhome.title\tWelcome\ncheckout.cta\tPay now\n"),
			parse:  strategyParse("strings.tsv"),
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalCSV(template, values, CSVParser{Delimiter: '\t'})
			},
			multiline: true,
		},
		{
			name: "toml",
			path: "en.toml",
			sample: textSample(`# App strings
title = "Welcome"
literal = 'C:\path'

[checkout]
cta = "Pay \"now\""
note = """
Two
lines"""
`),
			parse:     strategyParse("en.toml"),
			marshal:   MarshalTOML,
			multiline: true,
		},
		{
			name: "ini",
			path: "en.ini",
			sample: textSample(`; App strings
title = Welcome

[checkout]
cta = "Pay now"
note = Tax included ; inline comment
`),
			parse:   strategyParse("en.ini"),
			marshal: MarshalINI,
		},
		{
			name: "java properties",
			path: "messages.properties",
			sample: textSample(`# App strings
home.title=Welcome
home.subtitle = Caf\u00e9 open
home.multi=First \
    continued
key\ with\ spaces=Spaced key
`),
			parse:     strategyParse("messages.properties"),
			marshal:   MarshalJavaProperties,
			multiline: true,
		},
		{
			name: "php array",
			path: "en.php",
			sample: textSample(`<?php

return [
    // Home page
    'title' => 'Welcome',
    'quote' => 'It\'s here',
    "double" => "Say \"hi\"",
    'nested' => [
        'cta' => 'Pay now',
    ],
];
`),
			parse:     strategyParse("en.php"),
			marshal:   MarshalPHPArrayLocale,
			multiline: true,
		},
		{
			name: "fluent",
			path: "en.ftl",
			sample: textSample(`# Simple message
hello = Hello, world!
greeting = Hello, { $name }!
login =
    .placeholder = Email
    .aria-label = Login input
`),
			parse:   strategyParse("en.ftl"),
			marshal: MarshalFluent,
			translate: func(_ string, value string) string {
				// Fluent reads { as a placeable and a leading [ * . as syntax, so the
				// generic text would change meaning. Keep the escaping test to what
				// Fluent can hold as literal text.
				return value + ` "quoted" & 'bye' <now> 100% \ ü € 🎉`
			},
		},
		{
			name: "android xml",
			path: "res/values/strings.xml",
			sample: textSample(`<?xml version="1.0" encoding="utf-8"?>
<resources>
    <!-- Home title -->
    <string name="home_title">Welcome</string>
    <string name="apostrophe">It\'s here</string>
    <string name="not_translated" translatable="false">Brand</string>
    <plurals name="items">
        <item quantity="one">%d item</item>
        <item quantity="other">%d items</item>
    </plurals>
    <string-array name="days">
        <item>Monday</item>
        <item>Tuesday</item>
    </string-array>
</resources>
`),
			parse:   strategyParse("res/values/strings.xml"),
			marshal: MarshalAndroidXMLResources,
			// Android values are resource text: XML-escaped, with aapt's own
			// backslash escapes for quotes and line breaks.
			translate:        appendText(` Say \"hi\" &amp; \'bye\' &lt;now&gt; 100% {name} ü € 🎉 First\nline`),
			identityRewrites: false,
		},
		{
			name: "resx",
			path: "Strings.resx",
			sample: textSample(`<?xml version="1.0" encoding="utf-8"?>
<root>
  <resheader name="resmimetype">
    <value>text/microsoft-resx</value>
  </resheader>
  <data name="Title" xml:space="preserve">
    <value>Welcome</value>
    <comment>Home title</comment>
  </data>
  <data name="Cta" xml:space="preserve">
    <value>Pay &amp; go</value>
  </data>
</root>
`),
			parse:     strategyParse("Strings.resx"),
			marshal:   MarshalGenericXML,
			multiline: true,
		},
		{
			name: "qt linguist",
			path: "app_fr.ts",
			sample: textSample(`<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE TS>
<TS version="2.1" language="fr_FR" sourcelanguage="en">
<context>
    <name>MainWindow</name>
    <message>
        <location filename="main.cpp" line="10"/>
        <source>Open</source>
        <translation type="unfinished"></translation>
    </message>
    <message>
        <source>Save &amp; close</source>
        <comment>menu</comment>
        <translation>Enregistrer</translation>
    </message>
</context>
</TS>
`),
			parse: strategyParse("app_fr.ts"),
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalQtLinguist(template, values, "en", "fr_FR")
			},
			translate:        appendText(" " + xmlEscapeForTest(roundTripInline+" "+roundTripMultiline)),
			identityRewrites: true,
		},
		{
			name: "js locale module",
			path: "en.js",
			sample: textSample(`// Locale strings
export default {
  title: "Welcome",
  quote: 'It\'s here',
  template: ` + "`Hello`" + `,
  nested: {
    cta: "Pay now",
  },
};
`),
			parse:     strategyParse("en.js"),
			marshal:   MarshalJSTSLocaleModule,
			multiline: true,
		},
		{
			name: "ts locale module",
			path: "en.ts",
			sample: textSample(`const messages = {
  title: "Welcome",
  "home.cta": "Pay now",
} as const;

export default messages;
`),
			parse:     strategyParse("en.ts"),
			marshal:   MarshalJSTSLocaleModule,
			multiline: true,
		},
		{
			name: "srt",
			path: "movie.srt",
			sample: textSample(`1
00:00:01,000 --> 00:00:02,500
Hello there.

2
00:00:03,000 --> 00:00:05,000
Two lines
of dialogue.
`),
			parse: strategyParse("movie.srt"),
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalSubtitles(template, values, SubtitleSRT)
			},
			multiline: true,
		},
		{
			name: "webvtt",
			path: "movie.vtt",
			sample: textSample(`WEBVTT

NOTE A comment

intro
00:00:01.000 --> 00:00:02.500 align:start
Hello there.

00:00:03.000 --> 00:00:05.000
Two lines
of dialogue.
`),
			parse: strategyParse("movie.vtt"),
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalSubtitles(template, values, SubtitleVTT)
			},
			multiline: true,
		},
		{
			name: "sbv",
			path: "movie.sbv",
			sample: textSample(`0:00:01.000,0:00:02.500
Hello there.

0:00:03.000,0:00:05.000
Two lines
`),
			parse: strategyParse("movie.sbv"),
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalSubtitles(template, values, SubtitleSBV)
			},
			multiline: true,
		},
		{
			name: "svg",
			path: "banner.svg",
			sample: textSample(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="60">
  <title>Sale banner</title>
  <text x="10" y="20">Big sale</text>
  <text x="10" y="40"><tspan>Ends</tspan> <tspan>today</tspan></text>
</svg>
`),
			parse:   strategyParse("banner.svg"),
			marshal: MarshalSVG,
		},
		{
			name: "html",
			path: "email.html",
			sample: textSample(`<!DOCTYPE html>
<html>
<head>
  <title>Your order</title>
  <meta name="description" content="Order confirmation">
</head>
<body>
  <h1>Thanks for your order</h1>
  <p>Hello <b>Sam</b>, your order has <a href="https://example.com/o/1">shipped</a>.</p>
  <table><tr><td>Total</td><td>&euro;10</td></tr></table>
  <img src="logo.png" alt="Company logo">
</body>
</html>
`),
			parse:     strategyParse("email.html"),
			marshal:   withoutDiagnostics(MarshalHTML),
			translate: appendText(` — "quoted" & 'bye' a < b 100% ü 🎉`),
		},
		{
			name: "liquid",
			path: "page.liquid",
			sample: textSample(`<h1>{{ product.title }}</h1>
<p>Welcome to our store</p>
{% if customer %}
  <p>Hello {{ customer.name }}, good to see you</p>
{% endif %}
`),
			parse:        strategyParse("page.liquid"),
			marshal:      withoutDiagnostics(MarshalLiquid),
			translate:    appendText(` — "quoted" & 'bye' 100% ü 🎉`),
			contentKeyed: true,
		},
		{
			name: "markdown",
			path: "guide.md",
			sample: textSample(`# Getting started

Install the **CLI** and run ` + "`hl init`" + `.

- First item
- Second item with [a link](https://example.com)

| Name | Value |
| ---- | ----- |
| Plan | Free  |
`),
			parse: strategyParse("guide.md"),
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalMarkdown(template, values, false), nil
			},
			translate: markdownTranslate(` — "quoted" & 'bye' 100% ü 🎉`),
		},
		{
			name: "mdx",
			path: "guide.mdx",
			sample: textSample(`import { Callout } from "./callout";

# Getting started

<Callout type="info">Read this first</Callout>

Run the **CLI** to begin.
`),
			parse: strategyParse("guide.mdx"),
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalMarkdown(template, values, true), nil
			},
			translate: appendText(` — "quoted" & 'bye' 100% ü 🎉`),
		},
		{
			name: "asciidoc",
			path: "guide.adoc",
			sample: textSample(`= User guide

== Install

Install the *CLI* and run ` + "`hl init`" + `.

* First item
* Second item
`),
			parse: strategyParse("guide.adoc"),
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalAsciiDoc(template, values), nil
			},
			translate: appendText(` — "quoted" & 'bye' 100% ü 🎉`),
		},
		{
			name:   "plain text",
			path:   "notes.txt",
			sample: textSample("First paragraph of notes.\n\nSecond paragraph,\nwrapped over two lines.\n"),
			parse:  strategyParse("notes.txt"),
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalPlainText(template, values), nil
			},
			translate: appendText(` — "quoted" & 'bye' <now> 100% \ {name} ü 🎉`),
		},
		{
			name: "lottie",
			path: "animation.json",
			sample: textSample(`{"v":"5.7.4","fr":30,"ip":0,"op":60,"w":100,"h":100,"layers":[` +
				`{"ty":5,"nm":"Title","ind":1,"t":{"d":{"k":[{"s":{"t":"Hello","f":"Arial","s":12},"t":0}]}}},` +
				`{"ty":5,"nm":"Cta","ind":2,"t":{"d":{"k":[{"s":{"t":"Buy now","f":"Arial","s":12},"t":0}]}}}` +
				`]}`),
			parse: func(content []byte) (map[string]string, error) {
				values, _, err := ParseLottie(content)
				return values, err
			},
			marshal:          MarshalLottie,
			multiline:        true,
			identityRewrites: true,
		},
		{
			name: "xlsx",
			path: "strings.xlsx",
			sample: func(t *testing.T) []byte {
				return buildXLSX(t, map[string][]xlsxTestCell{
					"Strings": {
						{cell: "A1", value: "Key"},
						{cell: "B1", value: "English"},
						{cell: "C1", value: "French"},
						{cell: "A2", value: "home.title"},
						{cell: "B2", value: "Welcome"},
						{cell: "A3", value: "checkout.cta"},
						{cell: "B3", value: "Pay now"},
						{cell: "C3", value: "Payer"},
					},
				}, []string{"Strings"})
			},
			parse: func(content []byte) (map[string]string, error) {
				return ParseXLSXLocale(content, "en", "fr")
			},
			marshal: func(template []byte, values map[string]string) ([]byte, error) {
				return MarshalXLSX(template, values, "en", "fr")
			},
			binary:    true,
			multiline: true,
		},
		{
			name: "docx",
			path: "doc.docx",
			sample: func(t *testing.T) []byte {
				return zipOOXMLFixture(t, filepath.Join("testdata", "ooxml", "docx-basic"))
			},
			parse:     ooxmlParse(ReadDOCXEntries),
			marshal:   MarshalDOCX,
			translate: appendText(` — "quoted" & 'bye' <now> 100% \ ü 🎉`),
			binary:    true,
		},
		{
			name: "pptx",
			path: "deck.pptx",
			sample: func(t *testing.T) []byte {
				return zipOOXMLFixture(t, filepath.Join("testdata", "ooxml", "pptx-basic"))
			},
			parse:     ooxmlParse(ReadPPTXEntries),
			marshal:   MarshalPPTX,
			translate: appendText(` — "quoted" & 'bye' <now> 100% \ ü 🎉`),
			binary:    true,
		},
	}
}

func ooxmlParse(read func([]byte) ([]OOXMLEntry, error)) func([]byte) (map[string]string, error) {
	return func(content []byte) (map[string]string, error) {
		entries, err := read(content)
		if err != nil {
			return nil, err
		}
		values := make(map[string]string, len(entries))
		for _, entry := range entries {
			values[entry.Key] = entry.Text
		}
		return values, nil
	}
}

// markdownTranslate appends text to a segment. A table row is one segment, pipes
// included, so the text goes inside its last cell.
func markdownTranslate(suffix string) func(string, string) string {
	return func(_ string, value string) string {
		trimmed := strings.TrimRight(value, " \n")
		if strings.HasPrefix(trimmed, "|") && strings.HasSuffix(trimmed, "|") {
			return strings.TrimSuffix(trimmed, "|") + suffix + " |" + value[len(trimmed):]
		}
		return value + suffix
	}
}

func xmlEscapeForTest(text string) string {
	var b strings.Builder
	_ = xml.EscapeText(&b, []byte(text))
	return b.String()
}

func (f roundTripFormat) translation(key, value string) string {
	if f.translate != nil {
		return f.translate(key, value)
	}
	text := value + " " + roundTripInline
	if f.multiline {
		text += " " + roundTripMultiline
	}
	return text
}

func TestFormatsRoundTrip(t *testing.T) {
	for _, format := range roundTripFormats() {
		t.Run(format.name, func(t *testing.T) {
			template := format.sample(t)
			source, err := format.parse(template)
			if err != nil {
				t.Fatalf("parse sample: %v", err)
			}
			if len(source) == 0 {
				t.Fatalf("sample read no entries")
			}

			t.Run("identity", func(t *testing.T) {
				out, err := format.marshal(template, maps.Clone(source))
				if err != nil {
					t.Fatalf("marshal: %v", err)
				}
				if !format.binary && !format.identityRewrites && string(out) != string(template) {
					t.Errorf("writing the values back changed the file\n--- want\n%s\n--- got\n%s", template, out)
				}
				assertRoundTripValues(t, format, out, source)
			})

			translated := make(map[string]string, len(source))
			for key, value := range source {
				translated[key] = format.translation(key, value)
			}

			t.Run("translation", func(t *testing.T) {
				out, err := format.marshal(template, maps.Clone(translated))
				if err != nil {
					t.Fatalf("marshal: %v", err)
				}
				assertRoundTripValues(t, format, out, translated)

				again, err := format.marshal(out, maps.Clone(translated))
				if err != nil {
					t.Fatalf("marshal into own output: %v", err)
				}
				if !format.binary && string(again) != string(out) {
					t.Errorf("second write changed the file\n--- first\n%s\n--- second\n%s", out, again)
				}
			})

			t.Run("byte order mark", func(t *testing.T) {
				// Windows editors and some translation tools start UTF-8 files
				// with a byte order mark. It must not stop the file being read
				// or written.
				if format.binary {
					t.Skip("zip package")
				}
				withBOM := append([]byte("\ufeff"), template...)
				got, err := format.parse(withBOM)
				if err != nil {
					t.Fatalf("parse: %v", err)
				}
				if !maps.Equal(got, source) {
					t.Fatalf("read %q, want %q", got, source)
				}
				out, err := format.marshal(withBOM, maps.Clone(translated))
				if err != nil {
					t.Fatalf("marshal: %v", err)
				}
				assertRoundTripValues(t, format, out, translated)
			})

			t.Run("partial", func(t *testing.T) {
				// Only the first key (in sorted order) is translated; every other
				// entry must keep what the template had.
				keys := slices.Sorted(maps.Keys(source))
				partial := map[string]string{keys[0]: translated[keys[0]]}
				out, err := format.marshal(template, partial)
				if err != nil {
					t.Fatalf("marshal: %v", err)
				}
				want := maps.Clone(source)
				if format.prunesUnlisted {
					want = map[string]string{}
				}
				want[keys[0]] = translated[keys[0]]
				assertRoundTripValues(t, format, out, want)
			})
		})
	}
}

func assertRoundTripValues(t *testing.T, format roundTripFormat, out []byte, want map[string]string) {
	t.Helper()
	got, err := format.parse(out)
	if err != nil {
		t.Fatalf("parse output: %v\n%s", err, printable(format, out))
		return
	}
	if format.contentKeyed {
		gotValues := slices.Sorted(maps.Values(got))
		wantValues := slices.Sorted(maps.Values(want))
		if !slices.Equal(gotValues, wantValues) {
			t.Errorf("read back differs:\n  want %q\n  got  %q\n--- output\n%s", wantValues, gotValues, out)
		}
		return
	}
	var problems []string
	for _, key := range slices.Sorted(maps.Keys(want)) {
		gotValue, ok := got[key]
		switch {
		case !ok:
			problems = append(problems, "missing key "+quoteForTest(key))
		case gotValue != want[key]:
			problems = append(problems, "key "+quoteForTest(key)+"\n    want "+quoteForTest(want[key])+"\n    got  "+quoteForTest(gotValue))
		}
	}
	for _, key := range slices.Sorted(maps.Keys(got)) {
		if _, ok := want[key]; !ok {
			problems = append(problems, "unexpected key "+quoteForTest(key)+" = "+quoteForTest(got[key]))
		}
	}
	if len(problems) > 0 {
		t.Errorf("read back differs:\n  %s\n--- output\n%s", strings.Join(problems, "\n  "), printable(format, out))
	}
}

func printable(format roundTripFormat, content []byte) string {
	if format.binary {
		return "(binary)"
	}
	return string(content)
}

func quoteForTest(s string) string {
	return "\"" + strings.NewReplacer("\n", `\n`, "\t", `\t`, "\"", `\"`).Replace(s) + "\""
}
