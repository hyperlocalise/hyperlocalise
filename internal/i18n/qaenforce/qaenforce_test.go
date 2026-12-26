package qaenforce

import (
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/stretchr/testify/require"
)

const mustFixPlaceholders = `{"placeholder_mismatch":{"enabled":true,"severity":"error","dismissible":false}}`

func TestCheckRefusesMustFixPlaceholderMismatch(t *testing.T) {
	violations := Check([]byte(mustFixPlaceholders), segmentvalidate.Request{
		SourceText: "Hello {name}", TargetText: "Bonjour", TargetLocale: "fr",
	})
	require.NotEmpty(t, violations)
	require.Equal(t, "placeholder_mismatch", violations[0].CheckType)

	require.Empty(t, Check([]byte(mustFixPlaceholders), segmentvalidate.Request{
		SourceText: "Hello {name}", TargetText: "Bonjour {name}", TargetLocale: "fr",
	}))
}

func TestCheckIgnoresChecksThatAreNotMustFix(t *testing.T) {
	request := segmentvalidate.Request{SourceText: "Hello {name}", TargetText: "Bonjour", TargetLocale: "fr"}
	for _, policy := range []string{
		``,
		`not json`,
		`{"placeholder_mismatch":{"enabled":true,"severity":"error"}}`,
		`{"placeholder_mismatch":{"enabled":true,"severity":"warning","dismissible":false}}`,
		`{"placeholder_mismatch":{"enabled":false,"severity":"error","dismissible":false}}`,
		`{"placeholder_mismatch":{"enabled":true,"severity":"error","dismissible":false,"locales":{"fr":{"enabled":false,"severity":"error"}}}}`,
	} {
		require.Empty(t, Check([]byte(policy), request), policy)
	}
}

func TestCheckRunsMustFixQAModes(t *testing.T) {
	policy := []byte(`{"same_as_source":{"enabled":true,"severity":"error","dismissible":false}}`)
	violations := Check(policy, segmentvalidate.Request{SourceText: "Welcome back", TargetText: "Welcome back", TargetLocale: "fr"})
	require.NotEmpty(t, violations)
	require.Equal(t, "same_as_source", violations[0].CheckType)
}

func TestCheckSkipsEmptyText(t *testing.T) {
	require.Empty(t, Check([]byte(mustFixPlaceholders), segmentvalidate.Request{SourceText: "Hello {name}", TargetText: " ", TargetLocale: "fr"}))
}

func TestMustFixTypesHonoursLocaleOverrides(t *testing.T) {
	policy := []byte(`{"length":{"enabled":false,"severity":"warning","dismissible":false,"locales":{"de-de":{"enabled":true,"severity":"error"}}}}`)
	require.True(t, MustFixTypes(policy, "de_DE")["length"])
	require.False(t, MustFixTypes(policy, "fr")["length"])
}

func TestCheckKeepsWhitespaceApartFromFormat(t *testing.T) {
	request := segmentvalidate.Request{SourceText: "Welcome back", TargetText: " Bon retour", TargetLocale: "fr"}

	// Format must fix (to stop broken ICU) no longer refuses a stray leading space.
	require.Empty(t, Check([]byte(`{"format":{"enabled":true,"severity":"error","dismissible":false}}`), request))

	violations := Check([]byte(`{"whitespace_mismatch":{"enabled":true,"severity":"error","dismissible":false}}`), request)
	require.Len(t, violations, 1)
	require.Equal(t, "whitespace_mismatch", violations[0].CheckType)

	// Format must fix still refuses broken ICU.
	violations = Check([]byte(`{"format":{"enabled":true,"severity":"error","dismissible":false}}`), segmentvalidate.Request{
		SourceText: "{count, plural, one {# item} other {# items}}", TargetText: "{count, plural, one {# article} other {# articles}", TargetLocale: "fr",
	})
	require.NotEmpty(t, violations)
	require.Equal(t, "format", violations[0].CheckType)
}

func TestCheckRefusesTextOverTheCharacterLimitByDefault(t *testing.T) {
	over := segmentvalidate.Request{SourceText: "Save", TargetText: "Enregistrer", TargetLocale: "fr", MaxLength: 6}
	// No policy, a policy without length, and a stored length rule with no dismissible (every
	// policy saved before length was must fix by default) all refuse it.
	for _, policy := range []string{
		``,
		`null`,
		`{}`,
		`{"length":{"enabled":true,"severity":"error"}}`,
	} {
		violations := Check([]byte(policy), over)
		require.Len(t, violations, 1, policy)
		require.Equal(t, "length", violations[0].CheckType, policy)
	}
	// Within the limit, or with no limit, it passes.
	require.Empty(t, Check(nil, segmentvalidate.Request{SourceText: "Save", TargetText: "Sauver", TargetLocale: "fr", MaxLength: 6}))
	require.Empty(t, Check(nil, segmentvalidate.Request{SourceText: "Save", TargetText: "Enregistrer", TargetLocale: "fr"}))
}

func TestCheckLetsAProjectSavePastTheCharacterLimit(t *testing.T) {
	over := segmentvalidate.Request{SourceText: "Save", TargetText: "Enregistrer", TargetLocale: "fr", MaxLength: 6}
	for _, policy := range []string{
		`{"length":{"enabled":true,"severity":"error","dismissible":true}}`,
		`{"length":{"enabled":true,"severity":"warning"}}`,
		`{"length":{"enabled":false,"severity":"error"}}`,
		`{"length":{"enabled":true,"severity":"error","locales":{"fr":{"enabled":true,"severity":"warning"}}}}`,
		`not json`,
	} {
		require.Empty(t, Check([]byte(policy), over), policy)
	}
}

func TestCheckRefusesMustFixCustomChecks(t *testing.T) {
	policy := func(dismissible string) []byte {
		return []byte(`{"custom_check":{"enabled":true,"severity":"error","dismissible":` + dismissible + `,"rules":[{"id":"a","name":"No cheap","kind":"forbidden","pattern":"pas cher"}]}}`)
	}
	request := segmentvalidate.Request{SourceText: "Affordable", TargetText: "Pas cher", TargetLocale: "fr"}
	violations := Check(policy("false"), request)
	require.Len(t, violations, 1)
	require.Equal(t, "custom_check", violations[0].CheckType)
	require.Empty(t, Check(policy("true"), request))

	request.TargetText = "Abordable"
	require.Empty(t, Check(policy("false"), request))
}
