// Package promptctx builds what a file translation chunk's model call is told, and checks what
// comes back: the system prompt, the glossary terms and uploaded guidelines it carries, custom
// placeholder rules, and the outcome of each answer (accept, retry, review or hold).
//
// It is a port of the web app's TypeScript. Prompts must stay byte-identical to the TypeScript
// for the same inputs, so lengths and budgets count UTF-16 code units and trimming follows
// JavaScript's String.prototype.trim. The golden tests in testdata were written by running the
// TypeScript functions.
package promptctx

import (
	"strings"
	"unicode/utf16"
	"unicode/utf8"
)

// isJSSpace reports whether r is white space or a line terminator to JavaScript's trim.
func isJSSpace(r rune) bool {
	switch r {
	case '\t', '\n', '\v', '\f', '\r', ' ', 0x00A0, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF:
		return true
	}
	return r >= 0x2000 && r <= 0x200A
}

// jsTrim trims like JavaScript's String.prototype.trim.
func jsTrim(s string) string {
	return strings.TrimFunc(s, isJSSpace)
}

// jsTrimEnd trims like JavaScript's String.prototype.trimEnd.
func jsTrimEnd(s string) string {
	return strings.TrimRightFunc(s, isJSSpace)
}

// utf16Len is the length of s in UTF-16 code units, as JavaScript's String.length counts.
func utf16Len(s string) int {
	n := 0
	for _, r := range s {
		if r >= 0x10000 {
			n += 2
		} else {
			n++
		}
	}
	return n
}

// utf16Prefix is the first n UTF-16 code units of s, as JavaScript's slice(0, n) gives. A cut
// that would split a surrogate pair stops before the pair: Go strings cannot hold a lone
// surrogate.
func utf16Prefix(s string, n int) string {
	if n <= 0 {
		return ""
	}
	units := 0
	for i, r := range s {
		size := 1
		if r >= 0x10000 && r != utf8.RuneError {
			size = 2
		}
		if units+size > n {
			return s[:i]
		}
		units += size
	}
	return s
}

// compareUTF16 compares strings by UTF-16 code units, as JavaScript's < does.
func compareUTF16(a, b string) int {
	if a == b {
		return 0
	}
	ua, ub := utf16.Encode([]rune(a)), utf16.Encode([]rune(b))
	for i := 0; i < len(ua) && i < len(ub); i++ {
		if ua[i] != ub[i] {
			if ua[i] < ub[i] {
				return -1
			}
			return 1
		}
	}
	switch {
	case len(ua) < len(ub):
		return -1
	case len(ua) > len(ub):
		return 1
	}
	return 0
}
