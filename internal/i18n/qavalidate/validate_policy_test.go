package qavalidate

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
)

func writePolicyFile(t *testing.T, contents string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "qa-policy.json")
	if err := os.WriteFile(path, []byte(contents), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

func marshalPolicy(t *testing.T, policy Policy) string {
	t.Helper()
	data, err := json.Marshal(policy)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func TestLoadPolicyRoundTripsDefaultPolicy(t *testing.T) {
	want := DefaultPolicy()
	want.GlossaryTerms = []GlossaryTerm{{SourceTerm: "Save", TargetTerm: "Enregistrer", TargetLocale: "fr-FR"}}
	want.AcceptedWordsByLocale = map[string][]string{"fr-FR": {"Hyperlocalise"}}

	got, err := LoadPolicy(writePolicyFile(t, marshalPolicy(t, want)))
	if err != nil {
		t.Fatalf("LoadPolicy: %v", err)
	}
	if got.Version != PolicyVersion {
		t.Fatalf("version = %d", got.Version)
	}
	if len(got.Checks) != len(checkTypes) {
		t.Fatalf("checks = %d, want %d", len(got.Checks), len(checkTypes))
	}
	for name, setting := range want.Checks {
		if got.Checks[name] != setting {
			t.Fatalf("check %s = %+v, want %+v", name, got.Checks[name], setting)
		}
	}
	if len(got.GlossaryTerms) != 1 || !reflect.DeepEqual(got.GlossaryTerms[0], want.GlossaryTerms[0]) {
		t.Fatalf("glossary terms = %+v", got.GlossaryTerms)
	}
	if words := got.AcceptedWordsByLocale["fr-FR"]; len(words) != 1 || words[0] != "Hyperlocalise" {
		t.Fatalf("accepted words = %+v", got.AcceptedWordsByLocale)
	}
}

func TestLoadPolicyAddsGuidelineDefault(t *testing.T) {
	policy := DefaultPolicy()
	delete(policy.Checks, checkGuideline)

	got, err := LoadPolicy(writePolicyFile(t, marshalPolicy(t, policy)))
	if err != nil {
		t.Fatalf("LoadPolicy: %v", err)
	}
	setting := got.Checks[checkGuideline]
	if setting.Enabled || setting.Severity != "warning" {
		t.Fatalf("guideline = %+v", setting)
	}
}

func TestValidateBatchIgnoresGuidelineErrorSeverity(t *testing.T) {
	policy := DefaultPolicy()
	policy.Checks[checkGuideline] = Setting{Enabled: true, Severity: "error"}

	got, err := LoadPolicy(writePolicyFile(t, marshalPolicy(t, policy)))
	if err != nil {
		t.Fatalf("LoadPolicy: %v", err)
	}
	if setting := got.Checks[checkGuideline]; !setting.Enabled || setting.Severity != "error" {
		t.Fatalf("guideline = %+v", setting)
	}

	report, err := ValidateBatch(context.Background(), []Segment{{
		ID: "one", SourceText: "Hello", TargetText: "", TargetLocale: "fr-FR",
	}}, got)
	if err != nil {
		t.Fatalf("ValidateBatch: %v", err)
	}
	for _, result := range report.Results {
		for _, finding := range result.Checks {
			if finding.CheckType == checkGuideline {
				t.Fatalf("guideline finding = %+v", finding)
			}
		}
	}
}

func TestLoadPolicyAddsUnreachablePluralDefault(t *testing.T) {
	policy := DefaultPolicy()
	delete(policy.Checks, checkUnreachablePlural)

	got, err := LoadPolicy(writePolicyFile(t, marshalPolicy(t, policy)))
	if err != nil {
		t.Fatalf("LoadPolicy: %v", err)
	}
	if setting := got.Checks[checkUnreachablePlural]; !setting.Enabled || setting.Severity != "warning" {
		t.Fatalf("unreachable plural = %+v", setting)
	}
}

func TestLoadPolicyAddsNewerDefaults(t *testing.T) {
	policy := DefaultPolicy()
	delete(policy.Checks, checkStrayText)
	delete(policy.Checks, checkTagSpaces)

	got, err := LoadPolicy(writePolicyFile(t, marshalPolicy(t, policy)))
	if err != nil {
		t.Fatalf("LoadPolicy: %v", err)
	}
	for _, name := range []string{checkStrayText, checkTagSpaces} {
		if setting := got.Checks[name]; !setting.Enabled || setting.Severity != "warning" {
			t.Fatalf("%s = %+v", name, setting)
		}
	}
}

func TestLoadPolicyErrors(t *testing.T) {
	missingFormat := DefaultPolicy()
	delete(missingFormat.Checks, "format")

	badSeverity := DefaultPolicy()
	badSeverity.Checks["length"] = Setting{Enabled: true, Severity: "fatal"}

	unknownCheck := DefaultPolicy()
	unknownCheck.Checks["made_up"] = Setting{Enabled: true, Severity: "warning"}

	wrongVersion := DefaultPolicy()
	wrongVersion.Version = PolicyVersion + 1

	tests := []struct {
		name    string
		path    string
		wantErr string
	}{
		{name: "missing file", path: filepath.Join(t.TempDir(), "missing.json"), wantErr: "no such file"},
		{name: "invalid json", path: writePolicyFile(t, "{not json"), wantErr: "decode QA policy"},
		{name: "unknown field", path: writePolicyFile(t, `{"version":1,"checks":{},"extra":true}`), wantErr: "decode QA policy"},
		{name: "wrong version", path: writePolicyFile(t, marshalPolicy(t, wrongVersion)), wantErr: "unsupported QA policy version"},
		{name: "missing check", path: writePolicyFile(t, marshalPolicy(t, missingFormat)), wantErr: "missing format"},
		{name: "bad severity", path: writePolicyFile(t, marshalPolicy(t, badSeverity)), wantErr: "invalid severity for length"},
		{name: "unknown check", path: writePolicyFile(t, marshalPolicy(t, unknownCheck)), wantErr: "unknown QA check made_up"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := LoadPolicy(tt.path)
			if err == nil {
				t.Fatal("expected error")
			}
			if !strings.Contains(err.Error(), tt.wantErr) {
				t.Fatalf("err = %v, want substring %q", err, tt.wantErr)
			}
		})
	}
}

func TestValidateBatchRejectsInvalidInput(t *testing.T) {
	invalid := DefaultPolicy()
	invalid.Version = 0
	if _, err := ValidateBatch(context.Background(), nil, invalid); err == nil {
		t.Fatal("expected invalid policy error")
	}

	policy := DefaultPolicy()
	policy.Checks["spelling"] = Setting{Enabled: false, Severity: "warning"}
	_, err := ValidateBatch(context.Background(), []Segment{{ID: "one", SourceText: "Hi", TargetText: "Salut"}}, policy)
	if err == nil || !strings.Contains(err.Error(), "targetLocale is required") {
		t.Fatalf("err = %v, want targetLocale error", err)
	}
}

func TestValidateBatchOptInLocaleChecks(t *testing.T) {
	segment := Segment{ID: "one", SourceText: "You have 3 items.", TargetText: "vous avez 4 articles", TargetLocale: "fr-FR"}

	policy := DefaultPolicy()
	policy.Checks["spelling"] = Setting{Enabled: false, Severity: "warning"}
	report, err := ValidateBatch(context.Background(), []Segment{segment}, policy)
	if err != nil {
		t.Fatal(err)
	}
	punctuationByDefault := false
	for _, finding := range report.Results[0].Checks {
		switch finding.CheckType {
		case "numbers_mismatch", "character_case_mismatch":
			t.Fatalf("opt-in check %s ran while disabled by default", finding.CheckType)
		case "punctuation_mismatch":
			punctuationByDefault = finding.Severity == "warning"
		}
	}
	if !punctuationByDefault {
		t.Fatalf("punctuation_mismatch should warn by default, got %+v", report.Results[0].Checks)
	}

	policy.Checks["numbers_mismatch"] = Setting{Enabled: true, Severity: "error"}
	policy.Checks["punctuation_mismatch"] = Setting{Enabled: true, Severity: "warning"}
	policy.Checks["character_case_mismatch"] = Setting{Enabled: true, Severity: "warning"}
	report, err = ValidateBatch(context.Background(), []Segment{segment}, policy)
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]Finding{}
	for _, finding := range report.Results[0].Checks {
		got[finding.CheckType] = finding
	}
	for checkType, severity := range map[string]string{
		"numbers_mismatch":        "error",
		"punctuation_mismatch":    "warning",
		"character_case_mismatch": "warning",
	} {
		finding, ok := got[checkType]
		if !ok {
			t.Fatalf("missing %s in %+v", checkType, report.Results[0].Checks)
		}
		if finding.Severity != severity || finding.Category != "qa" || finding.RelatedTokens == nil {
			t.Fatalf("%s = %+v", checkType, finding)
		}
	}
}

func TestTypeForCheck(t *testing.T) {
	tests := []struct {
		check segmentvalidate.Check
		want  string
	}{
		{check: segmentvalidate.Check{ID: "qa-not-localized"}, want: "not_localized"},
		{check: segmentvalidate.Check{ID: "qa-whitespace-only"}, want: "whitespace_only"},
		{check: segmentvalidate.Check{ID: "qa-same-as-source"}, want: "same_as_source"},
		{check: segmentvalidate.Check{ID: "qa-escaped-char-mismatch"}, want: "escaped_char_mismatch"},
		{check: segmentvalidate.Check{ID: "qa-numbers-mismatch"}, want: "numbers_mismatch"},
		{check: segmentvalidate.Check{ID: "qa-punctuation-mismatch"}, want: "punctuation_mismatch"},
		{check: segmentvalidate.Check{ID: "qa-character-case-mismatch"}, want: "character_case_mismatch"},
		{check: segmentvalidate.Check{ID: "qa-unreachable-plural-case"}, want: checkUnreachablePlural},
		{check: segmentvalidate.Check{ID: "qa-stray-text"}, want: checkStrayText},
		{check: segmentvalidate.Check{ID: "qa-tag-spaces"}, want: checkTagSpaces},
		{check: segmentvalidate.Check{ID: "length"}, want: "length"},
		{check: segmentvalidate.Check{ID: "placeholder-parity", Category: "placeholder"}, want: "placeholder_mismatch"},
		{check: segmentvalidate.Check{ID: "format-parity", Category: "format"}, want: "format"},
		{check: segmentvalidate.Check{ID: "anything-else"}, want: "format"},
	}
	for _, tt := range tests {
		got := typeForCheck(tt.check)
		if got != tt.want {
			t.Errorf("typeForCheck(%+v) = %q, want %q", tt.check, got, tt.want)
		}
	}
	// Every mapped type must be a policy check, or ValidateBatch would drop it.
	known := map[string]bool{}
	for _, name := range checkTypes {
		known[name] = true
	}
	for _, tt := range tests {
		if !known[tt.want] {
			t.Errorf("typeForCheck result %q is not in checkTypes", tt.want)
		}
	}
}

func TestCategoryForCheck(t *testing.T) {
	for category, want := range map[string]string{
		"qa":          "qa",
		"length":      "length",
		"placeholder": "placeholder",
		"format":      "syntax",
		"icu":         "syntax",
		"":            "syntax",
	} {
		if got := categoryForCheck(segmentvalidate.Check{Category: category}); got != want {
			t.Errorf("categoryForCheck(%q) = %q, want %q", category, got, want)
		}
	}
}

func TestSpellingMessage(t *testing.T) {
	if got, want := spellingMessage("teh", nil), `"teh" may be misspelled.`; got != want {
		t.Fatalf("spellingMessage without suggestions = %q, want %q", got, want)
	}
	if got, want := spellingMessage("teh", []string{"the", "tea"}), `"teh" may be misspelled. Suggestions: the, tea.`; got != want {
		t.Fatalf("spellingMessage with suggestions = %q, want %q", got, want)
	}
}

// installFakeHunspell puts a hunspell script on PATH that flags every word as
// misspelled with four suggestions, plus an en_US dictionary on DICPATH.
func installFakeHunspell(t *testing.T) {
	t.Helper()
	root := t.TempDir()
	dictDir := filepath.Join(root, "dict")
	binDir := filepath.Join(root, "bin")
	for _, dir := range []string{dictDir, binDir} {
		if err := os.Mkdir(dir, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	for name, contents := range map[string]string{"en_US.aff": "SET UTF-8\n", "en_US.dic": "0\n"} {
		if err := os.WriteFile(filepath.Join(dictDir, name), []byte(contents), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	script := "#!/bin/sh\n[ \"$1\" = -l ] && exec tr -d '\\t'\nprintf 'Hunspell 1.7\\n'\ntr -d '\\t' | while IFS= read -r word; do\n" +
		"  [ -z \"$word\" ] && continue\n  printf '& %s 4 0: aa, bb, cc, dd\\n\\n' \"$word\"\ndone\n"
	if err := os.WriteFile(filepath.Join(binDir, "hunspell"), []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("DICPATH", dictDir)
	t.Setenv("PATH", binDir+string(os.PathListSeparator)+os.Getenv("PATH"))
}

// installWordListHunspell puts a hunspell script on PATH that knows exactly
// words, which holds a word list for each dictionary, and logs its arguments.
func installWordListHunspell(t *testing.T, words map[string][]string) (logPath string) {
	t.Helper()
	root := t.TempDir()
	logPath = filepath.Join(root, "calls.log")
	for dictionary, list := range words {
		for name, contents := range map[string]string{".aff": "SET UTF-8\n", ".dic": "0\n", ".words": strings.Join(list, "\n") + "\n"} {
			if err := os.WriteFile(filepath.Join(root, dictionary+name), []byte(contents), 0o600); err != nil {
				t.Fatal(err)
			}
		}
	}
	script := `#!/bin/sh
echo "$1 $(basename "$6")" >> "` + logPath + `"
if [ "$1" = -l ]; then tr -d '\t' | grep -vxFf "$6.words"; exit 0; fi
echo 'Hunspell 1.7'
tr -d '\t' | while IFS= read -r word; do
  if grep -qxF -- "$word" "$6.words"; then printf '*\n\n'; else printf '# %s 0\n\n' "$word"; fi
done
`
	if err := os.WriteFile(filepath.Join(root, "hunspell"), []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("DICPATH", root)
	t.Setenv("PATH", root+string(os.PathListSeparator)+os.Getenv("PATH"))
	return logPath
}

func TestValidateBatchSpellingAppliesSharedRules(t *testing.T) {
	logPath := installWordListHunspell(t, map[string][]string{
		"it_IT": {"Apri", "dell'area", "dell", "area"},
		"vi_VN": {"hoá", "khoá", "hoa"},
		"en_GB": {"colour"},
		"en_US": {"color"},
	})
	segments := []Segment{
		{ID: "source word", SourceText: "Open Crowdin", TargetText: "Apri Crowdin", TargetLocale: "it-IT"},
		{ID: "not in this source", SourceText: "Open", TargetText: "Apri Crowdin", TargetLocale: "it-IT"},
		{ID: "apostrophe", SourceText: "Area", TargetText: "dell’area", TargetLocale: "it-IT"},
		{ID: "article and source word", SourceText: "App", TargetText: "dell’app", TargetLocale: "it-IT"},
		{ID: "tone mark", SourceText: "Lock", TargetText: "khóa hóa", TargetLocale: "vi-VN"},
		{ID: "misspelled", SourceText: "Lock", TargetText: "khóaa", TargetLocale: "vi-VN"},
		{ID: "other variant", SourceText: "color", TargetText: "color", TargetLocale: "en-GB"},
	}

	report, err := ValidateBatch(context.Background(), segments, DefaultPolicy())
	if err != nil {
		t.Fatal(err)
	}
	got := map[string][]string{}
	for _, result := range report.Results {
		if len(result.SkippedChecks) > 0 {
			t.Fatalf("%s skipped %v", result.ID, result.SkippedChecks)
		}
		for _, check := range result.Checks {
			if check.CheckType == "spelling" {
				got[result.ID] = append(got[result.ID], check.RelatedTokens[0])
			}
		}
	}
	want := map[string][]string{
		"not in this source": {"Crowdin"},
		"misspelled":         {"khóaa"},
		"other variant":      {"color"},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("spelling findings = %v, want %v", got, want)
	}

	calls, err := os.ReadFile(logPath)
	if err != nil {
		t.Fatal(err)
	}
	// One list and one suggest call for each checked language, and one list call for en-US.
	if lines := strings.Count(string(calls), "\n"); lines != 7 {
		t.Fatalf("hunspell ran %d times, want 7:\n%s", lines, calls)
	}
}

func TestValidateBatchSpellingSkipsAcceptedPhrases(t *testing.T) {
	installFakeHunspell(t)

	policy := DefaultPolicy()
	policy.AcceptedWordsByLocale = map[string][]string{"en-US": {"Hyper Localise", "Node.js", "می\u200cخواهم"}}

	report, err := ValidateBatch(context.Background(), []Segment{
		{ID: "phrase", SourceText: "src", TargetText: "Hyper Localise Node.<b>js</b> می\u200cخواهم", TargetLocale: "en-US"},
		{ID: "alone", SourceText: "src", TargetText: "Hyper", TargetLocale: "en-US"},
	}, policy)
	if err != nil {
		t.Fatal(err)
	}
	if findings := spellingFindings(report.Results[0].Checks); len(findings) != 0 {
		t.Fatalf("phrase findings = %+v", findings)
	}
	// The same word outside the phrase is still checked.
	if findings := spellingFindings(report.Results[1].Checks); len(findings) != 1 {
		t.Fatalf("alone findings = %+v", findings)
	}
}

func TestValidateBatchSpellingMatchesCase(t *testing.T) {
	installFakeHunspell(t)

	policy := DefaultPolicy()
	policy.AcceptedWordsByLocale = map[string][]string{"en-US": {"iPhone", "AuthKit"}}
	policy.CaseSensitiveWordsByLocale = map[string][]string{"en_us": {"iPhone"}, "en-GB": {"iPad"}}

	report, err := ValidateBatch(context.Background(), []Segment{
		{ID: "exact", SourceText: "src", TargetText: "iPhone authkit", TargetLocale: "en-US"},
		{ID: "other", SourceText: "src", TargetText: "iPhone iphone", TargetLocale: "en-US"},
		{ID: "only", SourceText: "src", TargetText: "iPad", TargetLocale: "en-GB"},
	}, policy)
	if err != nil {
		t.Fatal(err)
	}
	if findings := spellingFindings(report.Results[0].Checks); len(findings) != 0 {
		t.Fatalf("exact findings = %+v", findings)
	}
	if findings := spellingFindings(report.Results[1].Checks); len(findings) != 1 || findings[0].RelatedTokens[0] != "iphone" {
		t.Fatalf("other casing findings = %+v", findings)
	}
	if findings := spellingFindings(report.Results[2].Checks); len(findings) != 0 {
		t.Fatalf("case-sensitive only findings = %+v", findings)
	}
}

func TestValidateBatchSpellingFindings(t *testing.T) {
	installFakeHunspell(t)

	policy := DefaultPolicy()
	policy.Checks["spelling"] = Setting{Enabled: true, Severity: "error"}
	policy.AcceptedWordsByLocale = map[string][]string{"en_US": {"Hyperlocalise"}}

	report, err := ValidateBatch(context.Background(), []Segment{
		{ID: "dedupe", SourceText: "src", TargetText: "Wrold wrold hyperlocalise", TargetLocale: "en-US"},
		{ID: "capped", SourceText: "src", TargetText: "alfa bravo charlie delta echo foxtrot golf", TargetLocale: "en-US"},
	}, policy)
	if err != nil {
		t.Fatal(err)
	}

	dedupe := spellingFindings(report.Results[0].Checks)
	if len(dedupe) != 1 {
		t.Fatalf("dedupe findings = %+v", dedupe)
	}
	finding := dedupe[0]
	if finding.Severity != "error" || finding.Category != "spelling" {
		t.Fatalf("finding = %+v", finding)
	}
	// The first spelling of a word wins, and suggestions are truncated to three.
	wantTokens := []string{"Wrold", "aa", "bb", "cc"}
	if strings.Join(finding.RelatedTokens, ",") != strings.Join(wantTokens, ",") {
		t.Fatalf("related tokens = %v, want %v", finding.RelatedTokens, wantTokens)
	}
	if finding.Message != `"Wrold" may be misspelled. Suggestions: aa, bb, cc.` {
		t.Fatalf("message = %q", finding.Message)
	}
	if report.Results[0].SkippedChecks != nil {
		t.Fatalf("skipped = %v", report.Results[0].SkippedChecks)
	}

	if capped := spellingFindings(report.Results[1].Checks); len(capped) != 5 {
		t.Fatalf("capped findings = %d, want 5: %+v", len(capped), capped)
	}
}

func spellingFindings(findings []Finding) []Finding {
	out := []Finding{}
	for _, finding := range findings {
		if finding.CheckType == "spelling" {
			out = append(out, finding)
		}
	}
	return out
}

func TestCollectSpellingSkipsWhenDictionaryMissing(t *testing.T) {
	installFakeHunspell(t)
	t.Setenv("DICPATH", t.TempDir())

	issues, skipped, err := collectSpelling(context.Background(), []Segment{
		{ID: "one", TargetText: "Wrold", TargetLocale: "en-US"},
	}, DefaultPolicy(), acceptedWordsByLocale(DefaultPolicy()), newCommandSpelling())
	if err != nil {
		t.Fatal(err)
	}
	if !skipped["en-US"] || len(issues) != 0 {
		t.Fatalf("issues = %v, skipped = %v", issues, skipped)
	}
}

func TestCollectSpellingDisabled(t *testing.T) {
	policy := DefaultPolicy()
	policy.Checks["spelling"] = Setting{Enabled: false, Severity: "warning"}
	issues, skipped, err := collectSpelling(context.Background(), []Segment{
		{ID: "one", TargetText: "Wrold", TargetLocale: "en-US"},
	}, policy, acceptedWordsByLocale(policy), newCommandSpelling())
	if err != nil {
		t.Fatal(err)
	}
	if len(issues) != 0 || len(skipped) != 0 {
		t.Fatalf("issues = %v, skipped = %v", issues, skipped)
	}
}

func TestValidateBatchWhitespaceMismatch(t *testing.T) {
	segment := Segment{ID: "one", SourceText: "Welcome back", TargetText: " Bon retour", TargetLocale: "fr-FR"}

	policy := DefaultPolicy()
	policy.Checks["spelling"] = Setting{Enabled: false, Severity: "warning"}
	report, err := ValidateBatch(context.Background(), []Segment{segment}, policy)
	if err != nil {
		t.Fatal(err)
	}
	checks := report.Results[0].Checks
	if len(checks) != 1 || checks[0].CheckType != "whitespace_mismatch" || checks[0].Severity != "warning" {
		t.Fatalf("checks = %+v, want one whitespace_mismatch warning", checks)
	}

	// A policy saved before the check existed keeps format on or off for it, as a warning.
	delete(policy.Checks, "whitespace_mismatch")
	policy.Checks["format"] = Setting{Enabled: false, Severity: "error"}
	report, err = ValidateBatch(context.Background(), []Segment{segment}, policy)
	if err != nil {
		t.Fatal(err)
	}
	if len(report.Results[0].Checks) != 0 {
		t.Fatalf("checks = %+v, want none when format was off", report.Results[0].Checks)
	}
}

func TestReconcileTurnsOffEveryCheckTheCallerLeftOut(t *testing.T) {
	policy := Policy{Version: PolicyVersion, Checks: map[string]Setting{
		"format":  {Enabled: true, Severity: "error"},
		"made_up": {Enabled: true, Severity: "warning"},
	}}
	unknown, missing := policy.Reconcile()
	if !slices.Equal(unknown, []string{"made_up"}) {
		t.Fatalf("unknown = %v", unknown)
	}
	if len(missing) != len(checkTypes)-1 {
		t.Fatalf("missing = %v, want every check but format", missing)
	}
	for name, setting := range policy.Checks {
		if setting.Enabled != (name == "format") {
			t.Errorf("%s enabled = %v", name, setting.Enabled)
		}
	}
	if err := policy.Validate(); err != nil {
		t.Fatal(err)
	}

	var empty Policy
	if _, missing := empty.Reconcile(); len(missing) != len(checkTypes) {
		t.Fatalf("missing = %v, want every check", missing)
	}
}
