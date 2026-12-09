package main

import "strings"

// likeEscaper escapes the backslash escape character and the LIKE wildcards.
var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// escapeLikeContains returns a LIKE pattern that matches term anywhere in a value, with `%`, `_`
// and `\` in term matched literally. Use it with `ESCAPE '\'`.
func escapeLikeContains(term string) string {
	return "%" + likeEscaper.Replace(term) + "%"
}
