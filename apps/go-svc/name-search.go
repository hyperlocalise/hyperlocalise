package main

import (
	"strings"
)

// nameSearchMaxWords bounds what one search asks of the database. Later words are ignored.
const nameSearchMaxWords = 8

var likeWildcards = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// containsPattern is the ILIKE pattern for text that holds what was typed: wildcards match as
// themselves.
func containsPattern(typed string) string {
	return "%" + likeWildcards.Replace(typed) + "%"
}

// nameSearchPatterns turns typed text into one ILIKE pattern per word, for
// `name ilike all($n::text[])`: every word must be in the name, in any order, and wildcards match
// as themselves. Nothing typed gives an empty slice, never nil: ILIKE ALL of an empty array matches
// every name, and of null none.
func nameSearchPatterns(raw string) []string {
	words := strings.Fields(raw)
	if len(words) > nameSearchMaxWords {
		words = words[:nameSearchMaxWords]
	}
	patterns := make([]string, len(words))
	for i, word := range words {
		patterns[i] = containsPattern(word)
	}
	return patterns
}
