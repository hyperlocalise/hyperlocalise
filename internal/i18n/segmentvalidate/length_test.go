package segmentvalidate

import (
	"slices"
	"testing"

	"github.com/stretchr/testify/require"
)

// The same cases as in apps/hyperlocalise-web/src/packages/strings/describing-strings/translation-length.test.ts.
func TestTranslationLength(t *testing.T) {
	for text, want := range map[string]int{
		"Bonjour": 7,
		"Prêt 🎉":  6,
		"กำลัง":   5,
		"{count, plural, one {# fichier} other {# fichiers}}":                             10,
		"Encore {count, plural, =0 {rien} one {# jour} other {# jours}} !":                16,
		"{n, plural, offset:1 one {a} other {abc}}":                                       3,
		"{g, select, female {Elle a {n, plural, one {# ami} other {# amis}}} other {Il}}": 13,
		"{n, plural, other {'{'x'}'}}":                                                    7,
		"{n, plural, other {l'ami {name}}}":                                               12,
		"{n, plural, other {}}":                                                           0,
		// Not closed, so it counts as it is written.
		"{n, plural, other {abc}":        23,
		"Hi {name}, {date, date, short}": 30,
	} {
		require.Equal(t, want, TranslationLength(text, MessageFormatAuto), text)
	}
	require.Equal(t, 24, TranslationLength("{n, plural, other {abc}}", MessageFormatI18next))
}

func TestValidateSegmentCountsTheLongestPluralForm(t *testing.T) {
	request := Request{
		SourceText: "{count, plural, one {# file} other {# files}}",
		TargetText: "{count, plural, one {# fichier} other {# fichiers}}",
		MaxLength:  10,
	}
	hasLengthCheck := func() bool {
		return slices.ContainsFunc(ValidateSegment(request), func(check Check) bool { return check.ID == "length" })
	}
	require.False(t, hasLengthCheck())
	request.MaxLength = 9
	require.True(t, hasLengthCheck())
}
