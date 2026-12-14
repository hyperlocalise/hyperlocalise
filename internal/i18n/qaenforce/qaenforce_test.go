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
