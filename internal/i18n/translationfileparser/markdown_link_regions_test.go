package translationfileparser

import (
	"reflect"
	"strings"
	"testing"
)

// linkRegionTexts parses content, finds the segment containing marker and returns the
// text of each link region with placeholder tokens removed.
func linkRegionTexts(t *testing.T, content string, mdx bool, marker string) []string {
	t.Helper()
	literals := MarkdownPlaceholderLiterals([]byte(content), mdx)
	entries, err := MarkdownParser{MDX: mdx}.Parse([]byte(content))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	var text string
	for _, value := range entries {
		if strings.Contains(value, marker) {
			text = value
		}
	}
	if text == "" {
		t.Fatalf("segment with %q not found in %#v", marker, entries)
	}
	var out []string
	for _, region := range MarkdownLinkRegions(text, literals) {
		out = append(out, markdownPlaceholderPattern.ReplaceAllString(text[region[0]:region[1]], ""))
	}
	return out
}

func TestMarkdownLinkRegions(t *testing.T) {
	cases := []struct {
		name    string
		content string
		mdx     bool
		marker  string
		want    []string
	}{
		{
			name:    "inline link across sentence break",
			content: "Intro. [Read this. Then continue](https://x). Done.\n",
			marker:  "Intro.",
			want:    []string{"Read this. Then continue"},
		},
		{
			name:    "image",
			content: "Intro. ![Alt one. Alt two](img.png). Done.\n",
			marker:  "Intro.",
			want:    []string{"Alt one. Alt two"},
		},
		{
			name:    "reference link",
			content: "Intro. [Read this. Then go][ref]. Done.\n\n[ref]: https://x\n",
			marker:  "Intro.",
			want:    []string{"Read this. Then go"},
		},
		{
			name:    "image nested in link is one outer region",
			content: "Intro. [![Alt. More](img.png)](https://x). Done.\n",
			marker:  "Intro.",
			want:    []string{"Alt. More"},
		},
		{
			name:    "two links",
			content: "See [A. B](https://a) and [C. D](https://c). Done.\n",
			marker:  "See",
			want:    []string{"A. B", "C. D"},
		},
		{
			name:    "no links",
			content: "One. Two `code`. Three.\n",
			marker:  "One.",
			want:    nil,
		},
		{
			name:    "mdx",
			content: "# Title\n\nIntro. [Read this. Then continue](https://x). Done.\n",
			mdx:     true,
			marker:  "Intro.",
			want:    []string{"Read this. Then continue"},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := linkRegionTexts(t, tc.content, tc.mdx, tc.marker)
			if !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("regions = %#v, want %#v", got, tc.want)
			}
		})
	}
}

func TestMarkdownLinkRegionsIgnoresUnpairedAndUnknownTokens(t *testing.T) {
	opener := "\x1eHLMDPH_AAAAAAAAAAAA_0\x1f"
	closer := "\x1eHLMDPH_BBBBBBBBBBBB_1\x1f"
	unknown := "\x1eHLMDPH_CCCCCCCCCCCC_2\x1f"
	literals := map[string]string{opener: "[", closer: "](https://x)"}
	cases := map[string]string{
		"closer without opener":  "Read. Then" + closer + ".",
		"opener without closer":  opener + "Read. Then.",
		"closer before opener":   closer + "Read. " + opener,
		"unknown token only":     "Read. " + unknown + " Then.",
		"unknown token as pair":  unknown + "Read. Then" + unknown,
		"no placeholders at all": "Read. Then.",
	}
	for name, text := range cases {
		t.Run(name, func(t *testing.T) {
			if regions := MarkdownLinkRegions(text, literals); regions != nil {
				t.Fatalf("regions = %v", regions)
			}
		})
	}
	if regions := MarkdownLinkRegions(opener+"a. b"+closer, nil); regions != nil {
		t.Fatalf("regions without literals = %v", regions)
	}
}
