package main

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestStringSearchCondition(t *testing.T) {
	_, _, ok := stringSearchCondition("  \x1f ")
	require.False(t, ok)

	condition, pattern, ok := stringSearchCondition(" 50%_off\\ ")
	require.True(t, ok)
	require.Equal(t, `%50\%\_off\\%`, pattern)
	require.Equal(t, stringSearchTextSQL+` ILIKE ? ESCAPE '\'`, condition, "matches the trigram index expression")

	_, pattern, ok = stringSearchCondition("ca\x1ffé")
	require.True(t, ok)
	require.Equal(t, "%café%", pattern, "drops the separator and composes accents")
	_, pattern, _ = stringSearchCondition("café")
	require.Equal(t, "%café%", pattern)

	condition, pattern, ok = stringSearchCondition("é")
	require.True(t, ok)
	require.Equal(t, "%é%", pattern)
	require.Contains(t, condition, "normalize(k.context, NFC) ILIKE ?")
	require.NotContains(t, condition, "chr(31)", "short terms have no trigrams, so they match each field")
}
