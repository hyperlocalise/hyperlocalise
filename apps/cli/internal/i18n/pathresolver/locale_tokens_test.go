package pathresolver

import "testing"

func TestLocaleCodeConversions(t *testing.T) {
	tests := []struct {
		locale     string
		android    string
		ios        string
		twoLetter  string
		underscore string
	}{
		{locale: "en", android: "en", ios: "en", twoLetter: "en", underscore: "en"},
		{locale: "pt-BR", android: "pt-rBR", ios: "pt-BR", twoLetter: "pt", underscore: "pt_BR"},
		{locale: "zh-Hans", android: "b+zh+Hans", ios: "zh-Hans", twoLetter: "zh", underscore: "zh_Hans"},
		{locale: "zh-Hans-CN", android: "b+zh+Hans+CN", ios: "zh-Hans-CN", twoLetter: "zh", underscore: "zh_Hans_CN"},
		{locale: "es-419", android: "b+es+419", ios: "es-419", twoLetter: "es", underscore: "es_419"},
		{locale: "zh-CN", android: "zh-rCN", ios: "zh-Hans", twoLetter: "zh", underscore: "zh_CN"},
		{locale: "zh-SG", android: "zh-rSG", ios: "zh-Hans", twoLetter: "zh", underscore: "zh_SG"},
		{locale: "zh-TW", android: "zh-rTW", ios: "zh-Hant", twoLetter: "zh", underscore: "zh_TW"},
		{locale: "zh-HK", android: "zh-rHK", ios: "zh-Hant-HK", twoLetter: "zh", underscore: "zh_HK"},
		{locale: "zh-MO", android: "zh-rMO", ios: "zh-Hant-MO", twoLetter: "zh", underscore: "zh_MO"},
		{locale: "PT-br", android: "PT-rBR", ios: "PT-br", twoLetter: "pt", underscore: "PT_br"},
	}
	for _, tt := range tests {
		t.Run(tt.locale, func(t *testing.T) {
			if got := AndroidCode(tt.locale); got != tt.android {
				t.Errorf("AndroidCode(%q) = %q, want %q", tt.locale, got, tt.android)
			}
			if got := IOSCode(tt.locale); got != tt.ios {
				t.Errorf("IOSCode(%q) = %q, want %q", tt.locale, got, tt.ios)
			}
			if got := TwoLetterCode(tt.locale); got != tt.twoLetter {
				t.Errorf("TwoLetterCode(%q) = %q, want %q", tt.locale, got, tt.twoLetter)
			}
			if got := UnderscoreLocale(tt.locale); got != tt.underscore {
				t.Errorf("UnderscoreLocale(%q) = %q, want %q", tt.locale, got, tt.underscore)
			}
		})
	}
}

func TestResolveTargetPathLocaleTokens(t *testing.T) {
	got := ResolveTargetPath("res/values-{{androidCode}}/{{iosCode}}.lproj/{{twoLetterCode}}/{{underscoreLocale}}.json", "en", "pt-BR")
	want := "res/values-pt-rBR/pt-BR.lproj/pt/pt_BR.json"
	if got != want {
		t.Fatalf("ResolveTargetPath = %q, want %q", got, want)
	}
}

func TestResolveTargetPathMapped(t *testing.T) {
	mapping := map[string]string{"pt-BR": "pt_BR", "zh-Hans": "zh-CN"}
	tests := []struct {
		pattern string
		target  string
		want    string
	}{
		{pattern: "locales/{{target}}.json", target: "pt-BR", want: "locales/pt_BR.json"},
		{pattern: "locales/[locale]/{{source}}.json", target: "zh-Hans", want: "locales/zh-CN/en.json"},
		{pattern: "docs/{{localeDir}}/index.mdx", target: "pt-BR", want: "docs/pt-BR/index.mdx"},
		{pattern: "locales/{{target}}.json", target: "fr", want: "locales/fr.json"},
		// Derived tokens come from the project locale, not the mapped code.
		{pattern: "values-{{androidCode}}/{{underscoreLocale}}", target: "zh-Hans", want: "values-b+zh+Hans/zh_Hans"},
	}
	for _, tt := range tests {
		if got := ResolveTargetPathMapped(tt.pattern, "en", tt.target, mapping); got != tt.want {
			t.Errorf("ResolveTargetPathMapped(%q, %q) = %q, want %q", tt.pattern, tt.target, got, tt.want)
		}
	}
}

func TestResolveSourcePathIgnoresTargetMapping(t *testing.T) {
	got := ResolveTargetPathMapped("docs/{{localeDir}}/[locale].json", "en", "en", map[string]string{"en": "en_US"})
	if got != "docs/en.json" {
		t.Fatalf("source path = %q, want docs/en.json", got)
	}
	if got := ResolveSourcePath("values-{{androidCode}}/{{twoLetterCode}}.xml", "en-US"); got != "values-en-rUS/en.xml" {
		t.Fatalf("ResolveSourcePath = %q", got)
	}
}
