package memoryinterchange

import (
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange/fixtures"
)

func TestParseTMXUsesHeaderSourceAndTuidKeys(t *testing.T) {
	content := `<?xml version="1.0"?><tmx version="1.4"><header srclang="en-US"/><body><tu tuid="one"><tuv xml:lang="fr-FR"><seg>Bonjour</seg></tuv><tuv xml:lang="en-US"><seg>Hello</seg></tuv></tu></body></tmx>`
	candidates, issues, header, err := Parse("tmx", content)
	if err != nil || len(issues) != 0 || header == nil || len(candidates) != 1 {
		t.Fatalf("Parse() = candidates=%d issues=%d header=%v err=%v", len(candidates), len(issues), header, err)
	}
	if candidates[0].SourceLocale != "en-US" || candidates[0].TargetLocale != "fr-FR" || candidates[0].SourceText != "Hello" || candidates[0].TargetText != "Bonjour" {
		t.Fatalf("unexpected candidate: %+v", candidates[0])
	}
	if candidates[0].ExternalKey == nil || *candidates[0].ExternalKey != "tmx:one:fr-FR" {
		t.Fatalf("unexpected external key: %v", candidates[0].ExternalKey)
	}
}

func TestCSVFormulaRoundTrip(t *testing.T) {
	rows := []Candidate{{SourceLocale: "en-US", TargetLocale: "fr-FR", SourceText: "=SUM(A1)", TargetText: "@mention", MatchScore: 100}}
	body, err := SerializeCSV(rows)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(body), FormulaEscapePrefix+"=SUM(A1)") {
		t.Fatalf("formula was not escaped: %s", body)
	}
	parsed, issues := ParseCSV(string(body))
	if len(issues) != 0 {
		t.Fatalf("CSV round trip issues: %+v", issues)
	}
	if len(parsed) != 1 || parsed[0].SourceText != "=SUM(A1)" || parsed[0].TargetText != "@mention" {
		t.Fatalf("CSV round trip failed: %+v", parsed)
	}
}

func TestParseInvalidTMXReportsIssue(t *testing.T) {
	_, issues, _, err := Parse("tmx", "<not-xml")
	if err != nil || len(issues) != 1 || issues[0].Code != "invalid_tmx" {
		t.Fatalf("unexpected invalid TMX result: issues=%+v err=%v", issues, err)
	}
}

func TestNormalizeSourceText(t *testing.T) {
	cases := map[string]string{
		"  Ａ  B\tC  ":             "A B C",
		"Save  your\nchanges":     "Save your changes",
		"US":                      "US",
		"us":                      "us",
		"\u00a0Hello\u2003World ": "Hello World",
		"\ufeffHi\u0085there":     "Hi there",
		"already normalized":      "already normalized",
	}
	for input, want := range cases {
		if got := NormalizeSourceText(input); got != want {
			t.Errorf("NormalizeSourceText(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestNormalizeSourceTextKeepsCaseDistinct(t *testing.T) {
	if NormalizeSourceText("US") == NormalizeSourceText("us") {
		t.Fatal("NormalizeSourceText folded case: \"US\" and \"us\" must be separate memory units")
	}
}

func TestFoldSourceText(t *testing.T) {
	if got := FoldSourceText("  Ａ  B\tC  "); got != "a b c" {
		t.Fatalf("FoldSourceText() = %q, want %q", got, "a b c")
	}
	if FoldSourceText("US") != FoldSourceText("us") {
		t.Fatal("FoldSourceText must fold case")
	}
}

func TestParseCSV_RejectsGenericSourceTargetHeader(t *testing.T) {
	csv := "source,target\nHello,Bonjour\n"
	candidates, issues := ParseCSV(csv)
	if len(candidates) != 0 {
		t.Fatalf("ParseCSV() len = %d, want 0 for non-locale header", len(candidates))
	}
	if len(issues) != 0 {
		t.Fatalf("ParseCSV() issues = %+v, want none", issues)
	}
}

func TestParseCSV_CanonicalizesLocaleHeaders(t *testing.T) {
	csv := "en-us,fr-fr\nHello,Bonjour\n"
	candidates, _ := ParseCSV(csv)
	if len(candidates) != 1 {
		t.Fatalf("ParseCSV() len = %d, want 1", len(candidates))
	}
	if candidates[0].SourceLocale != "en-US" || candidates[0].TargetLocale != "fr-FR" {
		t.Fatalf("unexpected locales: %+v", candidates[0])
	}
}

func TestParseCSV_ReportsInvalidLocales(t *testing.T) {
	csv := "source_locale,target_locale,source_text,target_text\nen-US,fr-FR,Hello,Bonjour\nbad locale,fr-FR,Hi,Salut\n"
	candidates, issues := ParseCSV(csv)
	if len(candidates) != 1 {
		t.Fatalf("ParseCSV() len = %d, want 1 valid row", len(candidates))
	}
	if len(issues) != 1 || issues[0].Code != "invalid_locale" {
		t.Fatalf("ParseCSV() issues = %+v, want one invalid_locale", issues)
	}
	if issues[0].UnitIndex == nil || *issues[0].UnitIndex != 3 {
		t.Fatalf("unexpected unit index: %+v", issues[0].UnitIndex)
	}
}

func TestParseCSV_CrowdinTwoColumnFixture(t *testing.T) {
	data, err := fixtures.Read("crowdin-two-column.csv")
	if err != nil {
		t.Fatal(err)
	}
	candidates, _ := ParseCSV(string(data))
	if len(candidates) != 2 {
		t.Fatalf("ParseCSV() len = %d, want 2", len(candidates))
	}
	if candidates[0].SourceLocale != "en" || candidates[0].TargetLocale != "vi" {
		t.Fatalf("unexpected locales: %+v", candidates[0])
	}
	if candidates[0].SourceText != "Discount" || candidates[0].TargetText != "Khuyến mãi" {
		t.Fatalf("unexpected first row: %+v", candidates[0])
	}
}

func TestParseTMX_CrowdinWithPropFixture(t *testing.T) {
	data, err := fixtures.Read("crowdin-with-prop.tmx")
	if err != nil {
		t.Fatal(err)
	}
	candidates, issues, header, err := Parse("tmx", string(data))
	if err != nil || len(issues) != 0 || header == nil || *header != "en" {
		t.Fatalf("Parse() = candidates=%d issues=%d header=%v err=%v", len(candidates), len(issues), header, err)
	}
	if len(candidates) != 2 {
		t.Fatalf("Parse() len = %d, want 2", len(candidates))
	}
	if candidates[0].ExternalKey == nil || *candidates[0].ExternalKey != "tmx:eccbc87e4b5ce2fe28308fd9f2a7baf33:vi" {
		t.Fatalf("unexpected external key: %v", candidates[0].ExternalKey)
	}
}

func TestSerializeTMX_ThenParse_RoundTripHLMDPH(t *testing.T) {
	const token = "\x1eHLMDPH_8E6DFE8F53EA_0\x1f"
	row := Candidate{
		SourceLocale: "en-US", TargetLocale: "fr-FR",
		SourceText: "Agents" + token + " automation", TargetText: "Agents et automatisation",
		MatchScore: 100, UnitIndex: 1,
	}
	tmx := string(SerializeTMX([]Candidate{row}))
	if !strings.Contains(tmx, "<!--Generated by hyperlocalise.com-->") {
		t.Fatalf("missing generator comment in export")
	}
	candidates, issues, _, err := Parse("tmx", tmx)
	if err != nil || len(issues) != 0 {
		t.Fatalf("Parse() issues=%+v err=%v", issues, err)
	}
	if len(candidates) != 1 {
		t.Fatalf("Parse() len = %d, want 1", len(candidates))
	}
	if !strings.Contains(tmx, `<ph x="1" type="x-HLMDPH_8E6DFE8F53EA_0">`) {
		t.Fatalf("expected internal placeholder exported as <ph>, got %s", tmx)
	}
	if candidates[0].SourceText != row.SourceText {
		t.Fatalf("expected internal placeholder restored on import, got %q", candidates[0].SourceText)
	}
}

func TestParseTMXKeepsOtherPlaceholderContent(t *testing.T) {
	tmx := `<tmx version="1.4"><header srclang="en"/><body><tu><tuv xml:lang="en"><seg>Use <ph x="1">&lt;b&gt;</ph>bold</seg></tuv><tuv xml:lang="fr"><seg>Utilisez <ph x="1">&lt;b&gt;</ph>gras</seg></tuv></tu></body></tmx>`
	candidates, issues, _ := ParseTMX(tmx)
	if len(issues) != 0 || len(candidates) != 1 {
		t.Fatalf("ParseTMX() candidates=%+v issues=%+v", candidates, issues)
	}
	if candidates[0].SourceText != "Use <b>bold" {
		t.Fatalf("expected third-party <ph> content kept as text, got %q", candidates[0].SourceText)
	}
}
