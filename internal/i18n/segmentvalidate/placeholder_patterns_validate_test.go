package segmentvalidate

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNormalizePlaceholderPatterns(t *testing.T) {
	got, err := NormalizePlaceholderPatterns([]string{`%\w+%`, "  ", `%\w+%`, `\[\[\w+\]\]`})
	require.NoError(t, err)
	require.Equal(t, []string{`%\w+%`, `\[\[\w+\]\]`}, got)

	empty, err := NormalizePlaceholderPatterns(nil)
	require.NoError(t, err)
	require.Empty(t, empty)

	for name, patterns := range map[string][]string{
		"invalid":       {`(`},
		"lookahead":     {`a(?=b)`},
		"backreference": {`(a)\1`},
		"matches empty": {`a*`},
		"too long":      {strings.Repeat("a", MaxCustomPlaceholderPatternLength+1)},
		"too many":      make21Patterns(),
	} {
		t.Run(name, func(t *testing.T) {
			_, err := NormalizePlaceholderPatterns(patterns)
			require.ErrorIs(t, err, ErrInvalidPlaceholderPatterns)
		})
	}
}

func make21Patterns() []string {
	out := make([]string, MaxCustomPlaceholderPatterns+1)
	for i := range out {
		out[i] = "x" + strings.Repeat("y", i+1)
	}
	return out
}
