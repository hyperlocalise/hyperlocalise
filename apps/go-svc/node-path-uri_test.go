package main

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNodePathExtnameMatchesNode(t *testing.T) {
	for _, tc := range []struct{ path, ext string }{
		{"locales/en.json", ".json"},
		{"a/b/en-fr.json", ".json"},
		{"README", ""},
		{"dir/README", ""},
		{".env", ""},
		{"dir/.env", ""},
		{"file.", "."},
		{"a.b/c", ""},
		{"a.b/c/", ""},
		{"..", ""},
		{"...", "."},
		{"..x", ".x"},
		{"./x.json", ".json"},
		{"x.tar.gz", ".gz"},
		{"/abs/path.yml", ".yml"},
		{"a//b.json//", ".json"},
		{"café/übersicht.json", ".json"},
		{"with space/file name.po", ".po"},
		{"quote'(x)*!~.json", ".json"},
		{"%2F.json", ".json"},
		{`a\b.json`, ".json"},
		{"", ""},
		{".", ""},
		{"/", ""},
		{"x/..", ""},
		{"x/.hidden.json", ".json"},
	} {
		require.Equal(t, tc.ext, nodePathExtname(tc.path), "extname(%q)", tc.path)
	}
}

func TestEncodeURIComponentMatchesJavaScript(t *testing.T) {
	for input, want := range map[string]string{
		"":                     "",
		"en-fr.json":           "en-fr.json",
		"a b.json":             "a%20b.json",
		"café-fr.json":         "caf%C3%A9-fr.json",
		"quote'(x)*!~-fr.json": "quote'(x)*!~-fr.json",
		`x;y=z,"q".json`:       "x%3By%3Dz%2C%22q%22.json",
		"😀.json":               "%F0%9F%98%80.json",
		"%2F-fr.json":          "%252F-fr.json",
		"a+b&c#d?e.json":       "a%2Bb%26c%23d%3Fe.json",
		"/:@":                  "%2F%3A%40",
		"\r\n\t":               "%0D%0A%09",
		string([]byte{0x80}):   "%80",
	} {
		require.Equal(t, want, encodeURIComponent(input), input)
		require.Equal(t, jsEncodeURIComponentRef(input), encodeURIComponent(input), input)
	}
}

func TestEncodeURIComponentUnreservedSet(t *testing.T) {
	require.Equal(t, 71, len(encodeURIComponentUnreservedChars))

	unreserved := 0
	for i := 0; i < 256; i++ {
		c := byte(i)
		got := encodeURIComponentUnreserved[c]
		want := jsEncodeURIComponentUnreserved(c)
		require.Equal(t, want, got, "byte 0x%02x", c)
		if got {
			unreserved++
		}

		input := string([]byte{c})
		require.Equal(t, jsEncodeURIComponentRef(input), encodeURIComponent(input), input)
	}
	require.Equal(t, 71, unreserved)
}

func jsEncodeURIComponentUnreserved(c byte) bool {
	switch {
	case c >= 'a' && c <= 'z', c >= 'A' && c <= 'Z', c >= '0' && c <= '9':
		return true
	case c == '-' || c == '_' || c == '.' || c == '!' || c == '~' || c == '*' || c == '\'' || c == '(' || c == ')':
		return true
	default:
		return false
	}
}

func jsEncodeURIComponentRef(value string) string {
	const hex = "0123456789ABCDEF"
	var b strings.Builder
	for i := 0; i < len(value); i++ {
		c := value[i]
		if jsEncodeURIComponentUnreserved(c) {
			b.WriteByte(c)
			continue
		}
		b.WriteByte('%')
		b.WriteByte(hex[c>>4])
		b.WriteByte(hex[c&0xf])
	}
	return b.String()
}

func TestRequestLogPathBoundsPublicProjectRoutes(t *testing.T) {
	require.Equal(t, "/v1/projects/{projectId}/{resource}", requestLogPath("/v1/projects/project_secret/strings"))
	require.Equal(t, "/v1/projects/{projectId}/{resource}", requestLogPath("/v1/projects/ext:crowdin:42"))
}
