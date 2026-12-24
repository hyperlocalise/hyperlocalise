package main

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNameSearchPatterns(t *testing.T) {
	require.Empty(t, nameSearchPatterns(" \t "))
	require.Equal(t, []string{"%Checkout%", "%fr%"}, nameSearchPatterns("  Checkout  fr "))
	require.Equal(t, []string{`%50\%%`, `%home\_page%`, `%a\\b%`}, nameSearchPatterns(`50% home_page a\b`))
	require.Len(t, nameSearchPatterns(strings.Repeat("a ", 50)), nameSearchMaxWords)
}

func TestContainsPattern(t *testing.T) {
	require.Equal(t, "%Checkout page%", containsPattern("Checkout page"))
	require.Equal(t, `%50\% home\_page a\\b%`, containsPattern(`50% home_page a\b`))
}
