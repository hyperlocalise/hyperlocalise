package segmentvalidate

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func runCustom(t *testing.T, rule CustomCheck, source, target, locale string) []Check {
	t.Helper()
	rule.ID, rule.Name = "r1", "House style"
	compiled := CompileCustomChecks([]CustomCheck{rule})
	require.Len(t, compiled, 1)
	return RunCustomChecks(compiled, source, target, locale)
}

func TestCustomCheckForbidden(t *testing.T) {
	rule := CustomCheck{Kind: CustomCheckForbidden, Pattern: "e-mail"}
	failed := runCustom(t, rule, "Email us", "Envoyez un E-mail ou un e-mail", "fr")
	require.Equal(t, []Check{{
		ID: "qa-custom-check:r1", Label: "House style", Status: StatusWarn, Category: "qa",
		Message:       "House style: Text that is not allowed: E-mail, e-mail",
		RelatedTokens: []string{"E-mail", "e-mail"},
	}}, failed)
	require.Empty(t, runCustom(t, rule, "Email us", "Envoyez un courriel", "fr"))

	rule.MatchCase = true
	require.Empty(t, runCustom(t, rule, "Email us", "E-mail", "fr"))
	rule.Message = "Use courriel."
	require.Equal(t, "House style: Use courriel.", runCustom(t, rule, "", "e-mail", "fr")[0].Message)

	// Plain text is not read as a regular expression.
	require.Empty(t, runCustom(t, CustomCheck{Kind: CustomCheckForbidden, Pattern: "a.c"}, "", "abc", "fr"))
	require.NotEmpty(t, runCustom(t, CustomCheck{Kind: CustomCheckForbidden, Pattern: "a.c", Regex: true}, "", "abc", "fr"))
}

func TestCustomCheckRequired(t *testing.T) {
	rule := CustomCheck{Kind: CustomCheckRequired, Pattern: "®", SourcePattern: "Acme"}
	require.Equal(t, "House style: Required text is missing.", runCustom(t, rule, "Try acme", "Essayez Acme", "fr")[0].Message)
	require.Empty(t, runCustom(t, rule, "Try acme", "Essayez Acme®", "fr"))
	require.Empty(t, runCustom(t, rule, "Try it", "Essayez", "fr"), "only strings whose source has the text")
	require.Empty(t, runCustom(t, rule, "Try acme", "  ", "fr"), "an empty translation is another check's")
}

func TestCustomCheckLocales(t *testing.T) {
	rule := CustomCheck{Kind: CustomCheckForbidden, Pattern: "ß", Locales: []string{"de_CH"}}
	require.NotEmpty(t, runCustom(t, rule, "Street", "Straße", "de-CH"))
	require.Empty(t, runCustom(t, rule, "Street", "Straße", "de-DE"))
}

func TestValidateSegmentRunsCustomChecks(t *testing.T) {
	custom := CompileCustomChecks([]CustomCheck{
		{ID: "a", Name: "One", Kind: CustomCheckForbidden, Pattern: "foo"},
		{ID: "bad", Name: "Broken", Kind: CustomCheckForbidden, Pattern: "(", Regex: true},
		{ID: "b", Name: "Two", Kind: CustomCheckRequired, Pattern: "bar"},
	})
	require.Len(t, custom, 2, "a rule that does not compile is left out")
	var ids []string
	for _, check := range ValidateSegment(Request{SourceText: "x", TargetText: "foo", TargetLocale: "fr", CustomChecks: custom}) {
		if strings.HasPrefix(check.ID, CustomCheckIDPrefix) {
			ids = append(ids, check.ID)
		}
	}
	require.Equal(t, []string{"qa-custom-check:a", "qa-custom-check:b"}, ids)
}

func TestNormalizeCustomChecks(t *testing.T) {
	valid := CustomCheck{ID: " a ", Name: " Name ", Kind: CustomCheckForbidden, Pattern: " x ", Locales: []string{"fr_FR", "fr-fr"}}
	normalized, err := NormalizeCustomChecks([]CustomCheck{valid})
	require.NoError(t, err)
	require.Equal(t, []CustomCheck{{ID: "a", Name: "Name", Kind: CustomCheckForbidden, Pattern: " x ", Locales: []string{"fr-fr"}}}, normalized)

	for name, change := range map[string]func(*CustomCheck){
		"no id":            func(c *CustomCheck) { c.ID = " " },
		"no name":          func(c *CustomCheck) { c.Name = "" },
		"long name":        func(c *CustomCheck) { c.Name = strings.Repeat("é", 81) },
		"unknown kind":     func(c *CustomCheck) { c.Kind = "other" },
		"no pattern":       func(c *CustomCheck) { c.Pattern = "" },
		"long pattern":     func(c *CustomCheck) { c.Pattern = strings.Repeat("a", 301) },
		"lookahead":        func(c *CustomCheck) { c.Pattern, c.Regex = "a(?=b)", true },
		"matches nothing":  func(c *CustomCheck) { c.Pattern, c.Regex = "a*", true },
		"broken source":    func(c *CustomCheck) { c.SourcePattern, c.Regex = "[", true },
		"unnamed language": func(c *CustomCheck) { c.Locales = []string{" "} },
	} {
		check := valid
		change(&check)
		_, err := NormalizeCustomChecks([]CustomCheck{check})
		require.ErrorIs(t, err, ErrInvalidCustomChecks, name)
	}
	_, err = NormalizeCustomChecks([]CustomCheck{valid, valid})
	require.ErrorIs(t, err, ErrInvalidCustomChecks, "same ID twice")
	_, err = NormalizeCustomChecks(make([]CustomCheck, MaxCustomChecks+1))
	require.ErrorIs(t, err, ErrInvalidCustomChecks)
}
