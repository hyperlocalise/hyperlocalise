package translationfileparser

import (
	"strings"
	"testing"
)

func TestValidateMarkdownInternalPlaceholdersEmpty(t *testing.T) {
	if err := ValidateMarkdownInternalPlaceholders("hello", "bonjour"); err != nil {
		t.Fatalf("expected nil, got %v", err)
	}
}

func TestValidateMarkdownInternalPlaceholdersMismatch(t *testing.T) {
	a := "before \x1eHLMDPH_ABCDEF0123456789_1\x1f after"
	b := "before after"
	if err := ValidateMarkdownInternalPlaceholders(a, b); err == nil {
		t.Fatal("expected error")
	}
}

func TestValidateMarkdownInternalPlaceholdersMatch(t *testing.T) {
	tok := "\x1eHLMDPH_ABCDEF0123456789_1\x1f"
	a := "x " + tok + " y"
	b := "a " + tok + " b"
	if err := ValidateMarkdownInternalPlaceholders(a, b); err != nil {
		t.Fatalf("expected nil, got %v", err)
	}
}

func TestRecoverMarkdownInternalPlaceholdersIntercomLinks(t *testing.T) {
	source := "For a public article to be enabled for Fin, it must be published, part of a live [Help Center](https://www.intercom.com/help/en/articles/1970126-get-started-with-help-center) and in a [collection.](https://www.intercom.com/help/en/articles/56647-create-collections-in-your-help-center)"
	protected, _, _ := protectStandardMarkdownInlineSyntax(source)
	tokens := MarkdownInternalPlaceholderTokens(protected)
	if len(tokens) != 4 {
		t.Fatalf("expected 4 tokens, got %d in %q", len(tokens), protected)
	}

	recovered, err := RecoverMarkdownInternalPlaceholders(protected, source)
	if err != nil {
		t.Fatalf("recover: %v", err)
	}
	if !markdownInternalPlaceholdersMatch(protected, recovered) {
		t.Fatalf("recovered tokens do not match source")
	}

	translated := "Pour qu'un article public soit activé pour Fin, il doit être publié, faire partie d'un [Help Center](https://www.intercom.com/help/en/articles/1970126-get-started-with-help-center) et d'une [collection.](https://www.intercom.com/help/en/articles/56647-create-collections-in-your-help-center)"
	recoveredFR, err := RecoverMarkdownInternalPlaceholders(protected, translated)
	if err != nil {
		t.Fatalf("recover translated: %v", err)
	}
	if err := ValidateMarkdownInternalPlaceholders(protected, recoveredFR); err != nil {
		t.Fatalf("validate recovered: %v", err)
	}

	dropped := "For a public article to be enabled for Fin, it must be published, part of a live [Help Center](https://www.intercom.com/help/en/articles/1970126-get-started-with-help-center) and in a collection."
	if _, err := RecoverMarkdownInternalPlaceholders(protected, dropped); err == nil {
		t.Fatal("expected dropped URL to fail recovery")
	}
}

func TestRecoverMarkdownInternalPlaceholdersIntercomHeadingID(t *testing.T) {
	source := "Build a comprehensive knowledge base {#h_61bff2dd7a}"
	protected, _, _ := protectStandardMarkdownInlineSyntax(source)
	if len(MarkdownInternalPlaceholderTokens(protected)) != 1 {
		t.Fatalf("expected heading id token, got %q", protected)
	}
	recovered, err := RecoverMarkdownInternalPlaceholders(protected, "Base de connaissances {#h_61bff2dd7a}")
	if err != nil {
		t.Fatalf("recover: %v", err)
	}
	if !strings.Contains(recovered, "\x1eHLMDPH_") {
		t.Fatalf("expected recovered heading id token, got %q", recovered)
	}
}

func TestValidateMarkdownRenderable(t *testing.T) {
	t.Parallel()
	page := []byte("See [first](/a) and [second](/b), then ![logo](/l.png).\n")
	sources, err := MarkdownParser{}.Parse(page)
	if err != nil || len(sources) != 1 {
		t.Fatalf("parse: %v %v", sources, err)
	}
	var source string
	for _, s := range sources {
		source = s
	}
	literals := MarkdownPlaceholderLiterals(page, false)
	tokens := markdownPlaceholderPattern.FindAllString(source, -1)
	if len(tokens) != 6 {
		t.Fatalf("tokens = %q", tokens)
	}
	open1, close1, open2, close2, open3, close3 := tokens[0], tokens[1], tokens[2], tokens[3], tokens[4], tokens[5]
	cases := []struct {
		name       string
		translated string
		ok         bool
	}{
		{"source", source, true},
		{"translated", "Voir " + open1 + "premier" + close1 + " et " + open2 + "second" + close2 + ", puis " + open3 + "logo" + close3 + ".", true},
		{"whole links swapped", "Voir " + open2 + "second" + close2 + " et " + open1 + "premier" + close1 + ", puis " + open3 + "logo" + close3 + ".", true},
		{"closer before opener", "Voir " + close1 + "premier" + open1 + " et " + open2 + "second" + close2 + open3 + close3, false},
		{"closers swapped", "Voir " + open1 + "premier" + close2 + " et " + open2 + "second" + close1 + open3 + close3, false},
		{"crossed", open1 + open2 + close1 + close2 + open3 + close3, false},
		{"orphan closer text", "](" + source, false},
		{"raw html", source + " <i>x</i>", false},
		{"marker byte", source + "\x1f", false},
	}
	for _, c := range cases {
		err := ValidateMarkdownRenderable(source, c.translated, literals)
		if (err == nil) != c.ok {
			t.Errorf("%s: err=%v, want ok=%v", c.name, err, c.ok)
		}
		_, diags := MarshalMarkdownWithDiagnostics(page, map[string]string{keyOf(sources): c.translated}, false)
		if fellBack := len(diags.SourceFallbackKeys) > 0; fellBack == c.ok {
			t.Errorf("%s: renderer fell back=%v, validator ok=%v", c.name, fellBack, c.ok)
		}
	}
	if err := ValidateMarkdownRenderable(source, close1+open1, nil); err != nil {
		t.Errorf("without literals the check must not guess: %v", err)
	}
}

func keyOf(entries map[string]string) string {
	for key := range entries {
		return key
	}
	return ""
}
