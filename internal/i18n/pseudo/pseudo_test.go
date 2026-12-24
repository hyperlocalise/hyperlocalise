package pseudo

import (
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
)

func TestTranslate(t *testing.T) {
	accentsOnly := Options{Accents: true}
	tests := []struct {
		name    string
		path    string
		source  string
		options Options
		want    string
	}{
		{"defaults", "en.json", "Save changes", DefaultOptions(), "[Šááṽéé çĥááñĝééš]"},
		{"longer without accents", "en.json", "Save", Options{ExpansionPercent: 100}, "Saaaveee"},
		{"no vowels", "en.json", "Try ", Options{ExpansionPercent: 100}, "Try~~~ "},
		{"spaces stay outside the brackets", "en.json", " Hi\n", Options{Brackets: true}, " [Hi]\n"},
		{"simple argument", "en.json", "Hi {name}!", accentsOnly, "Ĥí {name}!"},
		{"formatted argument", "en.json", "Due {when, date, short}", accentsOnly, "Ðúé {when, date, short}"},
		{"mustache", "en.json", "Hi {{ user.name }}", accentsOnly, "Ĥí {{ user.name }}"},
		{
			"plural branches", "en.json",
			"{count, plural, offset:1 =0 {none} one {# file} other {# files in {folder}}}", accentsOnly,
			"{count, plural, offset:1 =0 {ñóñé} one {# ƒíļé} other {# ƒíļéš íñ {folder}}}",
		},
		{
			"nested select", "en.json",
			"{g, select, a {{n, plural, one {her cat} other {her cats}}} other {x}}", accentsOnly,
			"{g, select, a {{n, plural, one {ĥéŕ çáţ} other {ĥéŕ çáţš}}} other {ẋ}}",
		},
		{"quoted braces", "en.json", "Type '{name}' here", accentsOnly, "Ţýþé '{name}' ĥéŕé"},
		{"printf", "en.po", "%1$s of %d (100%%)", accentsOnly, "%1$s óƒ %d (100%%)"},
		{"template", "en.json", "Hi ${name} and $t(common.bye)", accentsOnly, "Ĥí ${name} áñð $t(common.bye)"},
		{"tags and entities", "a.html", `<a href="/x" title="a > b">Go</a>&nbsp;on`, accentsOnly, `<a href="/x" title="a > b">Ĝó</a>&nbsp;óñ`},
		{"escapes", "a.properties", `One\nTwo é`, accentsOnly, `Óñé\nŢŵó é`},
		{"link and email", "en.json", "See https://a.io/b or ask me@a.io", accentsOnly, "Šéé https://a.io/b óŕ ášķ me@a.io"},
		{"internal token", "a.md", "Run \x1eHLMDPH_A_0\x1f now", accentsOnly, "Ŕúñ \x1eHLMDPH_A_0\x1f ñóŵ"},
		{"table row", "a.md", "| Name | `a|b` | 12 |", Options{Accents: true, Brackets: true}, "| [Ñáɱé] | `a|b` | 12 |"},
		{"task list item", "a.mdx", "[x] Done [here][ref] and [^note]", Options{Accents: true, Brackets: true}, "[x] [Ðóñé [ĥéŕé][ref] áñð [^note]]"},
		{"letters a PDF cannot have", "a.PDF", "Move box", accentsOnly, "Móvé bóx"},
		{"less than sign", "en.json", "a < b and c", accentsOnly, "á < ƀ áñð ç"},
		{"open brace", "en.po", "a { b", accentsOnly, "á { ƀ"},
		{"only a placeholder", "en.json", "{name}", DefaultOptions(), "{name}"},
		{"only digits", "en.json", "100 %", DefaultOptions(), "100 %"},
		{"empty", "en.json", "", DefaultOptions(), ""},
		{"other scripts keep their letters", "ja.json", "保存", DefaultOptions(), "[保存~]"},
		{
			"custom placeholder", "en.json", "Hi __NAME__ there",
			Options{Accents: true, PlaceholderPatterns: []string{`__[A-Z]+__`, `(`}},
			"Ĥí __NAME__ ţĥéŕé",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := New(tt.options).Translate(tt.path, tt.source); got != tt.want {
				t.Fatalf("Translate(%q) = %q, want %q", tt.source, got, tt.want)
			}
		})
	}
}

func TestTranslateSharesTheExtraLengthBetweenShortParts(t *testing.T) {
	source := strings.Repeat("a {x} ", 20)
	got := New(Options{ExpansionPercent: 50}).Translate("en.json", source)
	if added := len(got) - len(source); added != 10 {
		t.Fatalf("added %d letters to 20, want 10: %q", added, got)
	}
}

func TestLocale(t *testing.T) {
	for source, want := range map[string]string{
		"en": "en-XA", "en-US": "en-XA", "pt_BR": "pt-XA", "ZH-Hans-CN": "zh-XA", "": "en-XA",
	} {
		if got := Locale(source); got != want {
			t.Errorf("Locale(%q) = %q, want %q", source, got, want)
		}
		if !IsLocale(Locale(source)) {
			t.Errorf("IsLocale(%q) = false", Locale(source))
		}
	}
	for _, locale := range []string{"en", "en-US", "XA", "en-XA-x"} {
		if IsLocale(locale) {
			t.Errorf("IsLocale(%q) = true", locale)
		}
	}
}

func TestOptionsValidate(t *testing.T) {
	for percent, ok := range map[int]bool{-1: false, 0: true, 300: true, 301: false} {
		if err := (Options{ExpansionPercent: percent}).Validate(); (err == nil) != ok {
			t.Errorf("Validate(%d) = %v, want ok=%t", percent, err, ok)
		}
	}
}

func FuzzTranslate(f *testing.F) {
	for _, seed := range []string{
		"Hello {name}", "{n, plural, one {# a} other {# b}}", "<b>x</b> &amp; %s", "'{' a", "{a, select, b {", "\xff{\xfe}", "](", "`a",
	} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, source string) {
		for _, path := range []string{"en.json", "a.md", "a.html"} {
			got := New(DefaultOptions()).Translate(path, source)
			if utf8.ValidString(source) && !utf8.ValidString(got) {
				t.Fatalf("invalid UTF-8 from %q: %q", source, got)
			}
			if got != source && segmentvalidate.FirstValidationError(path, source, got) != nil {
				t.Fatalf("invalid translation of %q: %q", source, got)
			}
		}
	})
}
