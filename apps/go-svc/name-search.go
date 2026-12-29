package main

import (
	"fmt"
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

// everyWordClause finds rows where every word is in one of the columns, in any order and not all in
// the same one: "checkout german" finds a German query about checkout. It adds one argument per
// word. Nothing typed matches every row.
func everyWordClause(raw string, args []any, columns ...string) (string, []any) {
	words := nameSearchPatterns(raw)
	if len(words) == 0 {
		return "true", args
	}
	clauses := make([]string, len(words))
	for i, pattern := range words {
		args = append(args, pattern)
		matches := make([]string, len(columns))
		for j, column := range columns {
			matches[j] = fmt.Sprintf("%s ilike $%d", column, len(args))
		}
		clauses[i] = "(" + strings.Join(matches, " or ") + ")"
	}
	return "(" + strings.Join(clauses, " and ") + ")", args
}
