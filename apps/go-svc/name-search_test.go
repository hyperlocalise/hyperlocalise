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

func TestEveryWordClause(t *testing.T) {
	clause, args := everyWordClause(" ", []any{"org"}, "i.title")
	require.Equal(t, "true", clause)
	require.Equal(t, []any{"org"}, args)

	clause, args = everyWordClause("German 50%", []any{"org"}, "i.title", "p.name")
	require.Equal(t, "((i.title ilike $2 or p.name ilike $2) and (i.title ilike $3 or p.name ilike $3))", clause)
	require.Equal(t, []any{"org", "%German%", `%50\%%`}, args)
}
