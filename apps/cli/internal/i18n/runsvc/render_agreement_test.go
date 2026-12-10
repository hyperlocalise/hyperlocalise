package runsvc

import (
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

// renderFormat parses and renders one template format the way a run does.
type renderFormat struct {
	ext    string
	parse  func([]byte) (map[string]string, error)
	render func(template []byte, values map[string]string) []string // returns fallback keys
}

var renderFormats = []renderFormat{
	{
		ext:   ".html",
		parse: translationfileparser.HTMLParser{}.Parse,
		render: func(template []byte, values map[string]string) []string {
			_, diags := translationfileparser.MarshalHTML(template, values)
			return diags.SourceFallbackKeys
		},
	},
	{
		ext:   ".md",
		parse: translationfileparser.MarkdownParser{}.Parse,
		render: func(template []byte, values map[string]string) []string {
			_, diags := translationfileparser.MarshalMarkdownWithDiagnostics(template, values, false)
			return diags.SourceFallbackKeys
		},
	},
	{
		ext:   ".mdx",
		parse: translationfileparser.MarkdownParser{MDX: true}.Parse,
		render: func(template []byte, values map[string]string) []string {
			_, diags := translationfileparser.MarshalMarkdownWithDiagnostics(template, values, true)
			return diags.SourceFallbackKeys
		},
	},
	{
		ext:   ".adoc",
		parse: translationfileparser.AsciiDocParser{}.Parse,
		render: func(template []byte, values map[string]string) []string {
			_, diags := translationfileparser.MarshalAsciiDocWithDiagnostics(template, values)
			return diags.SourceFallbackKeys
		},
	},
	{
		ext:   ".liquid",
		parse: translationfileparser.LiquidParser{}.Parse,
		render: func(template []byte, values map[string]string) []string {
			_, diags := translationfileparser.MarshalLiquid(template, values)
			return diags.SourceFallbackKeys
		},
	},
}

const agreementAsciiDoc = `= Getting started

Read the *install guide* and the link:https://example.com[docs] before you start.

NOTE: Run ` + "`hl init`" + ` first, then {product-name} is ready.

* First _item_ here
* Second item with a footnote:[Details here.]

|===
| Name | Value
| Token | ` + "`abc`" + `
|===
`

const agreementMarkdown = `# Getting **started**

Read the [install guide](/install "Install") and ` + "`hl init`" + ` before you *start*.

- First **item** with <kbd>Ctrl</kbd>
- Second [item][ref] here

| Name | Value |
| --- | --- |
| Token | ` + "`abc`" + ` |

![Logo](/logo.png "Logo")

[ref]: https://example.com
`

func agreementTemplates(t *testing.T, ext string) map[string][]byte {
	t.Helper()
	root := filepath.Join("..", "..", "..", "..", "..")
	read := func(path string) []byte {
		content, err := os.ReadFile(filepath.Join(root, path))
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		return content
	}
	templates := map[string][]byte{}
	switch ext {
	case ".html":
		for _, name := range []string{"email-layout.html", "en-US.html", "formatting-test.html", "sentence-keys.html"} {
			templates[name] = read("tests/html/" + name)
		}
	case ".md":
		templates["en-US.md"] = read("tests/md/en-US.md")
		templates["synthetic.md"] = []byte(agreementMarkdown)
	case ".mdx":
		templates["en-US.mdx"] = read("tests/mdx/en-US.mdx")
	case ".adoc":
		templates["synthetic.adoc"] = []byte(agreementAsciiDoc)
	case ".liquid":
		dir := filepath.Join(root, "internal/i18n/translationfileparser/testdata/liquid/fixtures")
		entries, err := os.ReadDir(dir)
		if err != nil {
			t.Fatalf("read liquid fixtures: %v", err)
		}
		for _, entry := range entries {
			// malformed.liquid is a parse-error fixture.
			if strings.HasSuffix(entry.Name(), ".liquid") && entry.Name() != "malformed.liquid" {
				templates[entry.Name()] = read(filepath.Join("internal/i18n/translationfileparser/testdata/liquid/fixtures", entry.Name()))
			}
		}
	}
	return templates
}

var internalPlaceholderToken = regexp.MustCompile("\x1e[^\x1e\x1f]*\x1f")

// agreementCandidates are plausible model outputs for source, good and bad.
func agreementCandidates(source string) map[string]string {
	translated := "FR " + source
	candidates := map[string]string{
		"identical":    source,
		"translated":   translated,
		"stray end":    translated + "\x1f",
		"stray start":  "\x1e" + translated,
		"raw html":     translated + " <i>x</i>",
		"raw script":   translated + "<script>x</script>",
		"no text":      internalPlaceholderToken.ReplaceAllString(source, "$0"),
		"only markers": strings.Join(internalPlaceholderToken.FindAllString(source, -1), ""),
	}
	tokens := internalPlaceholderToken.FindAllString(source, -1)
	if len(tokens) > 0 {
		candidates["dropped first"] = strings.Replace(translated, tokens[0], "", 1)
		candidates["dropped last"] = strings.Replace(translated, tokens[len(tokens)-1], "", 1)
		candidates["dropped all"] = internalPlaceholderToken.ReplaceAllString(translated, "")
		candidates["duplicated"] = translated + tokens[0]
		candidates["broken token"] = strings.Replace(translated, tokens[0], strings.TrimSuffix(tokens[0], "\x1f"), 1)
		reversed := slices.Clone(tokens)
		slices.Reverse(reversed)
		candidates["reordered"] = "FR " + strings.Join(reversed, " mot ")
		candidates["spaced"] = "FR " + strings.Join(tokens, " ")
	}
	return candidates
}

// The run marks a string completed once its translation passes validation. For every format,
// a translation that passes must render: otherwise the file gets the source text while the
// run counted the string as translated. The post-render check catches it, but a model output
// that validates and still falls back is retried never and failed always, so validation must
// reject it up front.
func TestAcceptedTranslationsRenderInEveryFormat(t *testing.T) {
	t.Parallel()
	for _, format := range renderFormats {
		for name, template := range agreementTemplates(t, format.ext) {
			sources, err := format.parse(template)
			if err != nil {
				t.Fatalf("%s: parse: %v", name, err)
			}
			if len(sources) == 0 {
				t.Fatalf("%s: no segments", name)
			}
			var literals map[string]string
			if format.ext == ".md" || format.ext == ".mdx" {
				literals = translationfileparser.MarkdownPlaceholderLiterals(template, format.ext == ".mdx")
			}
			for key, source := range sources {
				if strings.TrimSpace(source) == "" {
					continue
				}
				task := Task{SourcePath: "page" + format.ext, SourceText: source, EntryKey: key, markdownLiterals: literals}
				for label, candidate := range agreementCandidates(source) {
					accepted, err := acceptTranslatedOutput(task, candidate)
					if err != nil {
						continue
					}
					values := make(map[string]string, len(sources))
					for k, v := range sources {
						values[k] = v
					}
					values[key] = accepted
					if slices.Contains(format.render(template, values), key) {
						t.Errorf("%s %s (%s): validation accepted %q but the renderer wrote the source", name, key, label, accepted)
					}
				}
			}
		}
	}
}

// The source text itself always renders: a string whose translation equals its source (a brand
// name, alt text, a year) is never a failure.
func TestSourceAsTranslationRendersInEveryFormat(t *testing.T) {
	t.Parallel()
	for _, format := range renderFormats {
		for name, template := range agreementTemplates(t, format.ext) {
			sources, err := format.parse(template)
			if err != nil {
				t.Fatalf("%s: parse: %v", name, err)
			}
			if fallback := format.render(template, sources); len(fallback) > 0 {
				t.Errorf("%s: rendering every source as its own translation fell back on %q", name, fallback)
			}
			for key, source := range sources {
				task := Task{SourcePath: "page" + format.ext, SourceText: source, EntryKey: key}
				if _, err := acceptTranslatedOutput(task, source); err != nil && strings.TrimSpace(source) != "" {
					t.Errorf("%s %s: source as translation rejected: %v", name, key, err)
				}
			}
		}
	}
}

// fuzzAgreementTemplates holds one small template per format, with placeholders of every kind.
var fuzzAgreementTemplates = []struct {
	ext      string
	template string
}{
	{".html", `<html><body><p>Get the <b>app</b> from <a href="/s" title="Store">the store</a>.</p><img src="a.png" alt="Logo"></body></html>`},
	{".md", agreementMarkdown},
	{".mdx", "Read the [install guide](/install) and `hl init`.\n"},
	{".adoc", agreementAsciiDoc},
	{".liquid", "<p>Hello {{ customer.name }}, see <b>{{ 'shop' | t }}</b> now.</p>\n"},
}

// FuzzAcceptedTranslationsRender mutates model output around a real segment of each format: any
// output the run accepts must render without falling back to the source.
func FuzzAcceptedTranslationsRender(f *testing.F) {
	for i := range fuzzAgreementTemplates {
		f.Add(uint8(i), uint8(0), "FR ", "", uint8(0), uint8(0))
		f.Add(uint8(i), uint8(1), "", "\x1f", uint8(1), uint8(0))
		f.Add(uint8(i), uint8(0), "\x1e", " <i>x</i>", uint8(2), uint8(1))
		f.Add(uint8(i), uint8(2), "Lisez ", ".", uint8(3), uint8(2))
	}
	f.Fuzz(func(t *testing.T, formatIndex, segmentIndex uint8, prefix, suffix string, op, arg uint8) {
		entry := fuzzAgreementTemplates[int(formatIndex)%len(fuzzAgreementTemplates)]
		var format renderFormat
		for _, candidate := range renderFormats {
			if candidate.ext == entry.ext {
				format = candidate
			}
		}
		template := []byte(entry.template)
		sources, err := format.parse(template)
		if err != nil || len(sources) == 0 {
			t.Skip()
		}
		keys := make([]string, 0, len(sources))
		for key := range sources {
			keys = append(keys, key)
		}
		slices.Sort(keys)
		key := keys[int(segmentIndex)%len(keys)]
		source := sources[key]
		tokens := internalPlaceholderToken.FindAllString(source, -1)
		candidate := source
		if len(tokens) > 0 {
			token := tokens[int(arg)%len(tokens)]
			switch op % 6 {
			case 1:
				candidate = strings.Replace(candidate, token, "", 1)
			case 2:
				candidate += token
			case 3:
				reversed := slices.Clone(tokens)
				slices.Reverse(reversed)
				candidate = strings.Join(reversed, " x ")
			case 4:
				candidate = strings.Replace(candidate, token, token[:len(token)/2], 1)
			case 5:
				candidate = strings.Replace(candidate, token, strings.ToLower(token), 1)
			}
		}
		candidate = prefix + candidate + suffix
		var literals map[string]string
		if entry.ext == ".md" || entry.ext == ".mdx" {
			literals = translationfileparser.MarkdownPlaceholderLiterals(template, entry.ext == ".mdx")
		}
		task := Task{SourcePath: "page" + entry.ext, SourceText: source, EntryKey: key, markdownLiterals: literals}
		accepted, err := acceptTranslatedOutput(task, candidate)
		if err != nil {
			return
		}
		values := make(map[string]string, len(sources))
		for k, v := range sources {
			values[k] = v
		}
		values[key] = accepted
		if slices.Contains(format.render(template, values), key) {
			t.Fatalf("%s %s: accepted %q but the renderer wrote the source", entry.ext, key, accepted)
		}
	})
}
