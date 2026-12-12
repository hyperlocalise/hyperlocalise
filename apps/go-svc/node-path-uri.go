package main

import "strings"

// nodePathExtname is Node's path.extname, so file names match the web app's.
func nodePathExtname(path string) string {
	startDot, startPart, end := -1, 0, -1
	matchedSlash := true
	preDotState := 0
	for i := len(path) - 1; i >= 0; i-- {
		c := path[i]
		if c == '/' {
			if !matchedSlash {
				startPart = i + 1
				break
			}
			continue
		}
		if end == -1 {
			matchedSlash = false
			end = i + 1
		}
		if c == '.' {
			if startDot == -1 {
				startDot = i
			} else if preDotState != 1 {
				preDotState = 1
			}
		} else if startDot != -1 {
			preDotState = -1
		}
	}
	if startDot == -1 || end == -1 || preDotState == 0 ||
		(preDotState == 1 && startDot == end-1 && startDot == startPart+1) {
		return ""
	}
	return path[startDot:end]
}

// encodeURIComponentUnreservedChars is the ECMA-262 uriUnescaped set:
// uriAlpha / DecimalDigit / "-" / "_" / "." / "!" / "~" / "*" / "'" / "(" / ")"
const encodeURIComponentUnreservedChars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.!~*'()"

var encodeURIComponentUnreserved = func() [256]bool {
	var table [256]bool
	for i := 0; i < len(encodeURIComponentUnreservedChars); i++ {
		table[encodeURIComponentUnreservedChars[i]] = true
	}
	return table
}()

// encodeURIComponent percent-encodes using JavaScript encodeURIComponent rules.
func encodeURIComponent(value string) string {
	escapeCount := 0
	for i := 0; i < len(value); i++ {
		if !encodeURIComponentUnreserved[value[i]] {
			escapeCount++
		}
	}
	if escapeCount == 0 {
		return value
	}

	const hex = "0123456789ABCDEF"
	var b strings.Builder
	b.Grow(len(value) + escapeCount*2)
	for i := 0; i < len(value); i++ {
		c := value[i]
		if encodeURIComponentUnreserved[c] {
			b.WriteByte(c)
			continue
		}
		b.WriteByte('%')
		b.WriteByte(hex[c>>4])
		b.WriteByte(hex[c&0xf])
	}
	return b.String()
}

func isOfficeTranslationSource(sourcePath string) bool {
	switch strings.ToLower(nodePathExtname(sourcePath)) {
	case ".xlsx", ".xls", ".docx", ".pptx":
		return true
	default:
		return false
	}
}
