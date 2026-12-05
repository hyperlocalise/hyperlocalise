package segmentvalidate

import (
	"strings"
	"testing"
)

// FirstValidationError is the gate the CLI run executor applies to model
// output. It must reject a translation that drops or adds a printf, Qt or
// template placeholder, because shipping one breaks string formatting at
// runtime.
func TestFirstValidationErrorRejectsPlaceholderDrift(t *testing.T) {
	t.Parallel()

	cases := []struct {
		name, path, source, target string
	}{
		{"strings drops %@", "en.lproj/Localizable.strings", "%@ of %@", "%@"},
		{"json drops %s", "en.json", "%s of %s", "%s"},
		{"android drops positional", "values/strings.xml", "%1$s of %2$d", "%1$s"},
		{"po drops named", "messages.po", "%(name)s here", "ici"},
		{"adds a placeholder", "en.json", "Hello %s", "Bonjour %s %s"},
		{"changes the verb", "en.json", "%d files", "%s fichiers"},
		{"unknown path drops %s", "", "Hi %s", "Salut"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			err := FirstValidationError(tc.path, tc.source, tc.target)
			if err == nil {
				t.Fatalf("FirstValidationError(%q, %q, %q) = nil, want a placeholder error", tc.path, tc.source, tc.target)
			}
			if !strings.Contains(err.Error(), "translation invariant violation") {
				t.Fatalf("error %q is not an invariant violation, so runsvc would not retry it", err)
			}
		})
	}
}

func TestFirstValidationErrorAcceptsReorderedPlaceholders(t *testing.T) {
	t.Parallel()

	cases := []struct {
		name, path, source, target string
	}{
		{"positional reorder", "values/strings.xml", "%1$s of %2$s", "%2$s de %1$s"},
		{"identical repeated", "en.lproj/Localizable.strings", "%@ of %@", "%@ sur %@"},
		{"named reorder", "messages.po", "%(a)s and %(b)s", "%(b)s et %(a)s"},
		{"no placeholders", "en.json", "Hello", "Bonjour"},
		{"escaped percent", "en.json", "100%% done", "100%% fait"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			if err := FirstValidationError(tc.path, tc.source, tc.target); err != nil {
				t.Fatalf("FirstValidationError(%q, %q, %q) = %v, want nil", tc.path, tc.source, tc.target, err)
			}
		})
	}
}

// The gate and the editor's ValidateSegment must agree on dropped or added
// placeholders. ValidateSegment also flags pure reorders; the gate allows them,
// so pairs whose placeholders are only reordered are skipped.
func TestFirstValidationErrorAgreesWithValidateSegmentOnPlaceholders(t *testing.T) {
	t.Parallel()

	paths := []string{"", "en.json", "values/strings.xml", "en.lproj/Localizable.strings", "messages.po", "en.yaml"}
	pairs := [][2]string{
		{"%s of %s", "%s"},
		{"%1$s of %2$d", "%1$s"},
		{"%(name)s here", "ici"},
		{"%@ and %@", "%@"},
		{"Hello %s", "Bonjour"},
		{"Hello", "Bonjour %s"},
		{"%d items", "%d éléments"},
		{"{{count}} items", "{{count}} éléments"},
		{"%1$s of %2$s", "%2$s de %1$s"},
	}
	compared := 0
	for _, path := range paths {
		for _, pair := range pairs {
			source, target := pair[0], pair[1]
			segmentFails := false
			for _, check := range ValidateSegment(Request{SourceText: source, TargetText: target, SourcePath: path}) {
				if check.ID == "format-extra-placeholder-mismatch" && check.Status == StatusFail {
					segmentFails = true
				}
			}
			if !segmentFails || isPlaceholderReorder(source, target) {
				continue
			}
			compared++
			if err := FirstValidationError(path, source, target); err == nil {
				t.Errorf("path %q: ValidateSegment flags %q -> %q as a placeholder mismatch but the gate accepts it", path, source, target)
			}
		}
	}
	if compared == 0 {
		t.Fatal("no pair reached the comparison; the table no longer exercises the gate")
	}
}

func isPlaceholderReorder(source, target string) bool {
	return validateExtraPlaceholderMultiset(source, target) == nil
}

// Turkish and some other locales write the percent sign before the number.
// "%20" must not count as an added Qt placeholder when the source has none.
func TestFirstValidationErrorAcceptsPrefixPercentTranslations(t *testing.T) {
	t.Parallel()

	cases := []struct {
		name, path, source, target string
	}{
		{"turkish percent", "en.json", "Save 20% today", "Bugün %20 tasarruf edin"},
		{"turkish percent with printf", "en.json", "%s saves 20%", "%s %20 tasarruf eder"},
		{"unknown path", "", "Up to 50% off", "%50'ye varan indirim"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			if err := FirstValidationError(tc.path, tc.source, tc.target); err != nil {
				t.Fatalf("FirstValidationError(%q, %q, %q) = %v, want nil", tc.path, tc.source, tc.target, err)
			}
			if err := ValidateExtraPlaceholderParity(tc.source, tc.target); err != nil {
				t.Fatalf("ValidateExtraPlaceholderParity(%q, %q) = %v, want nil", tc.source, tc.target, err)
			}
		})
	}
}

// Qt sources still need every Qt token in the translation.
func TestFirstValidationErrorKeepsQtParityWhenSourceUsesQt(t *testing.T) {
	t.Parallel()

	if err := FirstValidationError("app_tr.ts", "%1 of %2", "%1 / %2 / %3"); err == nil {
		t.Fatal("FirstValidationError accepted an added Qt placeholder in a Qt source")
	}
	if err := FirstValidationError("app_tr.ts", "%1 of %2", "%1"); err == nil {
		t.Fatal("FirstValidationError accepted a dropped Qt placeholder")
	}
}
