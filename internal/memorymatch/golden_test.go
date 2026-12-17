package memorymatch

import (
	"encoding/json"
	"os"
	"strconv"
	"testing"
)

// golden.json is written by the web app's memory-match-golden.test.ts from the TypeScript
// matcher; both matchers must reproduce it exactly.
type goldenMatch struct {
	Score          int     `json:"score"`
	NormalizedText *string `json:"normalizedText"`
}

type golden struct {
	Normalize []struct {
		Input    string `json:"input"`
		Expected string `json:"expected"`
	} `json:"normalize"`
	Similarity []struct {
		Left             string `json:"left"`
		Right            string `json:"right"`
		SourceSimilarity int    `json:"sourceSimilarity"`
		MemoryMatchScore int    `json:"memoryMatchScore"`
	} `json:"similarity"`
	Groups []struct {
		Name    string   `json:"name"`
		Sources []string `json:"sources"`
		Queries []struct {
			Text  string      `json:"text"`
			Index goldenMatch `json:"index"`
			Scan  goldenMatch `json:"scan"`
		} `json:"queries"`
	} `json:"groups"`
}

func readGolden(t *testing.T) golden {
	t.Helper()
	data, err := os.ReadFile("testdata/golden.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases golden
	if err := json.Unmarshal(data, &cases); err != nil {
		t.Fatal(err)
	}
	if len(cases.Groups) == 0 {
		t.Fatal("golden file has no groups")
	}
	return cases
}

func toGolden(match Match) goldenMatch {
	if !match.HasText {
		return goldenMatch{Score: match.Score}
	}
	text := match.NormalizedText
	return goldenMatch{Score: match.Score, NormalizedText: &text}
}

func sameMatch(got, want goldenMatch) bool {
	if got.Score != want.Score || (got.NormalizedText == nil) != (want.NormalizedText == nil) {
		return false
	}
	return got.NormalizedText == nil || *got.NormalizedText == *want.NormalizedText
}

func describe(match goldenMatch) string {
	if match.NormalizedText == nil {
		return strconv.Itoa(match.Score) + " <none>"
	}
	return strconv.Itoa(match.Score) + " " + strconv.Quote(*match.NormalizedText)
}

func TestGoldenNormalize(t *testing.T) {
	for _, c := range readGolden(t).Normalize {
		if got := NormalizeSourceText(c.Input); got != c.Expected {
			t.Errorf("NormalizeSourceText(%q) = %q, want %q", c.Input, got, c.Expected)
		}
	}
}

func TestGoldenSimilarity(t *testing.T) {
	for _, c := range readGolden(t).Similarity {
		if got := SourceSimilarity(c.Left, c.Right); got != c.SourceSimilarity {
			t.Errorf("SourceSimilarity(%q, %q) = %d, want %d", c.Left, c.Right, got, c.SourceSimilarity)
		}
		if got := MemoryMatchScore(c.Left, c.Right); got != c.MemoryMatchScore {
			t.Errorf("MemoryMatchScore(%q, %q) = %d, want %d", c.Left, c.Right, got, c.MemoryMatchScore)
		}
	}
}

func TestGoldenMatches(t *testing.T) {
	for _, group := range readGolden(t).Groups {
		t.Run(group.Name, func(t *testing.T) {
			index := NewIndex(group.Sources)
			scan := NewScan(group.Sources)
			for _, query := range group.Queries {
				if got := toGolden(index.BestMatch(query.Text)); !sameMatch(got, query.Index) {
					t.Errorf("Index %q = %s, want %s", query.Text, describe(got), describe(query.Index))
				}
				if got := toGolden(scan.BestMatch(query.Text)); !sameMatch(got, query.Scan) {
					t.Errorf("Scan %q = %s, want %s", query.Text, describe(got), describe(query.Scan))
				}
			}
		})
	}
}

// Keeping only the queries' raw texts for exact matches must not change any score.
func TestGoldenMatchesForQueries(t *testing.T) {
	for _, group := range readGolden(t).Groups {
		queries := make([]string, len(group.Queries))
		for i, query := range group.Queries {
			queries[i] = query.Text
		}
		index := NewIndexForQueries(group.Sources, queries)
		for i, match := range index.BestMatches(queries, 4) {
			if got := toGolden(match); !sameMatch(got, group.Queries[i].Index) {
				t.Errorf("%s: %q = %s, want %s", group.Name, queries[i], describe(got), describe(group.Queries[i].Index))
			}
		}
	}
}
