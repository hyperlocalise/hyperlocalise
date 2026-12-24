package pseudo

import (
	"testing"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
)

// The texts are what our JavaScript package writes for the same messages, in ICU syntax.
func TestTranslateWritesTheTextOfPseudolocalise(t *testing.T) {
	for source, want := range map[string]map[Style]string{
		"my name is {name}": {
			StyleAccents:  "ṁẏ ńâṁè íś {name}",
			StyleBrackets: "[!! ṁẏ ńâṁṁṁè íííś  !!]{name}",
			StyleLong:     "မြ······ṁẏ ńâṁè íś {name}······မြ",
			StyleReadable: "မြ······mẏ nâmè ís {name}······မြ",
		},
		"HELLO WORLD": {
			StyleAccents:  "ḢḔĻĻÕ ẄÕŔĻḊ",
			StyleBrackets: "[!! ḢḔĻĻĻĻÕ ẄÕŔŔŔĻḊ !!]",
			StyleLong:     "မြ······ḢḔĻĻÕ ẄÕŔĻḊ······မြ",
			StyleReadable: "မြ······HELLO WORLD······မြ",
		},
		"Click <b>here</b> to continue": {
			StyleAccents:  "Ḉĺíćǩ <b>ḫèŕè</b> ṭŏ ćŏńṭíńůè",
			StyleBrackets: "[!! Ḉĺíííćǩ  !!]<b>[!! ḫèŕŕŕè !!]</b>[!!  ṭŏŏŏ ćŏŏŏńṭíííńůèèè !!]",
			StyleLong:     "မြ··········Ḉĺíćǩ <b>ḫèŕè</b> ṭŏ ćŏńṭíńůè··········မြ",
			StyleReadable: "မြ··········Clíck <b>hèrè</b> tŏ cŏntínůè··········မြ",
		},
		"Hello 世界 🌍 abc": {
			StyleBrackets: "[!! Ḣèĺĺĺĺŏ 世界 🌍 âḃććć !!]",
			StyleLong:     "မြ········Ḣèĺĺŏ 世界 🌍 âḃć········မြ",
		},
		"Delete {count, plural, one {# file} other {# files}} from {folder}?": {
			StyleBrackets: "[!! Ḋèĺĺĺèṭèèè  !!]{count, plural, one {#[!!  ḟíííĺè !!]} other {#[!!  ḟíííĺèśśś !!]}}[!!  ḟŕŕŕŏṁ  !!]{folder}[!! ? !!]",
			StyleLong:     "မြ············Ḋèĺèṭè {count, plural, one {# ḟíĺè} other {# ḟíĺèś}} ḟŕŏṁ {folder}?············မြ",
		},
		"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ": {
			StyleLong:     "မြ·······················âḃćḋèḟĝḫíĵǩĺṁńŏṗɋŕśṭůṿẘẋẏẓḀḂḈḊḔḞḠḢḬĴḴĻḾŊÕṔɊŔṠṮŨṼẄẌŸƵ·······················မြ",
			StyleReadable: "မြ·······················âbcdèfghíjklmnŏpqrstůvwxẏzABCDEFGHIJKLMNOPQRSTUVWXYZ·······················မြ",
		},
		"Save your changes before you leave this page, or they will be lost for good.": {
			StyleReadable: "မြ·························Sâvè ẏŏůr chângès bèfŏrè ẏŏů lèâvè thís pâgè, ŏr thèẏ wíll bè lŏst fŏr gŏŏd.·························မြ",
		},
	} {
		for style, want := range want {
			if got := New(style, nil).Translate("en.json", source); got != want {
				t.Errorf("%s of %q:\n got %q\nwant %q", style, source, got, want)
			}
		}
	}
}

func TestTranslateKeepsTheSyntaxOfFiles(t *testing.T) {
	tests := []struct {
		name   string
		path   string
		style  Style
		source string
		want   string
	}{
		{"spaces around the text", "en.po", StyleBrackets, " Hi\n", " [!! Ḣí !!]\n"},
		{"formatted argument", "en.json", StyleAccents, "Due {when, date, short}", "Ḋůè {when, date, short}"},
		{"mustache", "en.json", StyleAccents, "Hi {{ user.name }}", "Ḣí {{ user.name }}"},
		{
			"nested select", "en.json", StyleBrackets,
			"{g, select, a {{n, plural, one {# cat} other {# cats}}} other {#x}}",
			"{g, select, a {{n, plural, one {#[!!  ćâââṭ !!]} other {#[!!  ćâââṭś !!]}}} other {[!! #ẋ !!]}}",
		},
		{"quoted braces", "en.json", StyleAccents, "Type '{'name'}' here", "Ṯẏṗè '{'ńâṁè'}' ḫèŕè"},
		{"printf", "en.po", StyleBrackets, "%1$s of %d (100%%)", "%1$s[!!  ŏḟḟḟ  !!]%d[!!  (100%%) !!]"},
		{"template", "en.json", StyleAccents, "Hi ${name} and $t(common.bye)", "Ḣí ${name} âńḋ $t(common.bye)"},
		{"tags and entities", "a.html", StyleBrackets, `<a href="/x" title="a > b">Go</a>&nbsp;on`, `<a href="/x" title="a > b">[!! Ḡŏ !!]</a>[!! &nbsp;ŏń !!]`},
		{"escapes", "a.properties", StyleBrackets, `One\nTwo é`, `[!! Õńèèè\nṮṮṮẘŏ é !!]`},
		{"link and email", "en.json", StyleBrackets, "See https://a.io/b or ask me@a.io", "[!! Ṡèèèè https://a.io/b ŏŕŕŕ âśśśǩ me@a.io !!]"},
		{"internal token", "a.md", StyleAccents, "Run \x1eHLMDPH_A_0\x1f now", "Ŕůń \x1eHLMDPH_A_0\x1f ńŏẘ"},
		{"table row", "a.md", StyleBrackets, "| Name | `a|b` | 12 |", "| [!! Ŋâṁṁṁè !!] | `a|b` | 12 |"},
		{"task list item", "a.mdx", StyleLong, "[x] Done [here][ref]", "[x] မြ········Ḋŏńè [ḫèŕè][ref]········မြ"},
		{"letters a PDF cannot have", "a.PDF", StyleLong, "Move box", "······Ḿŏvè bŏx······"},
		{"less than sign", "en.json", StyleAccents, "a < b and c", "â < ḃ âńḋ ć"},
		{"open brace", "en.po", StyleAccents, "a { b", "â { ḃ"},
		{"only a placeholder", "en.json", StyleLong, "{name}", "{name}"},
		{"only digits", "en.json", StyleBrackets, "100 %", "100 %"},
		{"empty", "en.json", StyleLong, "", ""},
		{"only spaces", "en.json", StyleLong, " \n ", " \n "},
		{"other scripts keep their letters", "ja.json", StyleBrackets, "保存", "[!! 保存 !!]"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := New(tt.style, nil).Translate(tt.path, tt.source); got != tt.want {
				t.Fatalf("Translate(%q) =\n%q, want\n%q", tt.source, got, tt.want)
			}
		})
	}
}

func TestTranslateKeepsCustomPlaceholders(t *testing.T) {
	got := New(StyleAccents, []string{`__[A-Z]+__`, `(`}).Translate("en.json", "Hi __NAME__ there")
	if want := "Ḣí __NAME__ ṭḫèŕè"; got != want {
		t.Fatalf("got %q, want %q", got, want)
	}
}

func TestLocale(t *testing.T) {
	for source, want := range map[string]string{
		"en": "en-XB", "en-US": "en-XB", "pt_BR": "pt-XB", "ZH-Hans-CN": "zh-XB", "": "en-XB",
	} {
		got := Locale(source, StyleBrackets)
		if got != want {
			t.Errorf("Locale(%q) = %q, want %q", source, got, want)
		}
		if style, err := StyleOf(got); err != nil || style != StyleBrackets || !IsLocale(got) {
			t.Errorf("StyleOf(%q) = %q, %v", got, style, err)
		}
	}
	for _, locale := range []string{"", "en", "en-US", "XA", "en-XE", "en-XA-x"} {
		if _, err := StyleOf(locale); err == nil || IsLocale(locale) {
			t.Errorf("%q is taken for a pseudo-locale", locale)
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
			for _, style := range []Style{StyleAccents, StyleBrackets, StyleLong, StyleReadable} {
				got := New(style, nil).Translate(path, source)
				if utf8.ValidString(source) && !utf8.ValidString(got) {
					t.Fatalf("invalid UTF-8 from %q: %q", source, got)
				}
				if got != source && segmentvalidate.FirstValidationError(path, source, got) != nil {
					t.Fatalf("invalid translation of %q: %q", source, got)
				}
			}
		}
	})
}
