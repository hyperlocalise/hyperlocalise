package contenteditor

import (
	"strings"
	"unicode/utf8"
)

func IsDictionaryTrimRune(r rune) bool {
	if r <= ' ' {
		return r == ' ' || (r >= '\t' && r <= '\r')
	}
	switch r {
	case '\u00a0', '\u1680', '\u2000', '\u2001', '\u2002', '\u2003', '\u2004', '\u2005', '\u2006', '\u2007', '\u2008', '\u2009', '\u200a', '\u2028', '\u2029', '\u202f', '\u205f', '\u3000', '\ufeff':
		return true
	}
	return false
}

// Match JavaScript String.trim, including the BOM commonly found in word files.
func TrimDictionaryInput(value string) string {
	if value == "" {
		return ""
	}
	// BOLT OPTIMIZATION: ASCII fast path to avoid TrimFunc when bounds are non-whitespace.
	if value[0] > ' ' && value[0] < utf8.RuneSelf && value[len(value)-1] > ' ' && value[len(value)-1] < utf8.RuneSelf {
		return value
	}
	// BOLT OPTIMIZATION: Use top-level function to avoid closure allocation and strings.ContainsRune.
	return strings.TrimFunc(value, IsDictionaryTrimRune)
}
