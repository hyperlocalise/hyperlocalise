package promptctx

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
)

// The fixtures in testdata were written by running the TypeScript functions this package ports.

func readFixture(t *testing.T, name string, into any) {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("testdata", name))
	require.NoError(t, err)
	require.NoError(t, json.Unmarshal(data, into))
}

func deref(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

type promptFixture struct {
	Name                string         `json:"name"`
	Context             SandboxContext `json:"context"`
	Locale              string         `json:"locale"`
	SourceTexts         []string       `json:"sourceTexts"`
	Instructions        *string        `json:"instructions"`
	PlaceholderPatterns []string       `json:"placeholderPatterns"`
	Feedback            []string       `json:"feedback"`
	ChunkGlossaryTerms  []GlossaryTerm `json:"chunkGlossaryTerms"`
	JoinedInstructions  *string        `json:"joinedInstructions"`
	Expected            string         `json:"expected"`
}

func TestGoldenPrompts(t *testing.T) {
	var fixtures []promptFixture
	readFixture(t, "prompts.json", &fixtures)
	require.NotEmpty(t, fixtures)
	for _, fixture := range fixtures {
		t.Run(fixture.Name, func(t *testing.T) {
			chunk := ChunkContext(fixture.Context, fixture.Locale, fixture.SourceTexts)
			require.Equal(t, fixture.ChunkGlossaryTerms, chunk.GlossaryTerms)
			joined := JoinInstructions(
				deref(fixture.Instructions),
				CustomPlaceholderInstructions(fixture.SourceTexts, fixture.PlaceholderPatterns),
				joinLines(fixture.Feedback),
			)
			require.Equal(t, deref(fixture.JoinedInstructions), joined)
			require.Equal(t, fixture.Expected, BuildChunkPrompt(ChunkPrompt{
				Context:             fixture.Context,
				Locale:              fixture.Locale,
				SourceTexts:         fixture.SourceTexts,
				Instructions:        deref(fixture.Instructions),
				PlaceholderPatterns: fixture.PlaceholderPatterns,
				Feedback:            fixture.Feedback,
			}))
		})
	}
}

func joinLines(lines []string) string {
	out := ""
	for i, line := range lines {
		if i > 0 {
			out += "\n"
		}
		out += line
	}
	return out
}

func TestGoldenPlaceholders(t *testing.T) {
	var fixture struct {
		Mismatch []struct {
			SourceText     string               `json:"sourceText"`
			TranslatedText string               `json:"translatedText"`
			Patterns       []string             `json:"patterns"`
			ApprovedText   *string              `json:"approvedText"`
			Expected       *PlaceholderMismatch `json:"expected"`
			Feedback       *string              `json:"feedback"`
		} `json:"mismatch"`
		Partition struct {
			Patterns     []string          `json:"patterns"`
			Kept         map[string]string `json:"kept"`
			RejectedKeys []string          `json:"rejectedKeys"`
		} `json:"partition"`
		Joins []struct {
			Parts    []*string `json:"parts"`
			Expected *string   `json:"expected"`
		} `json:"joins"`
		CapFeedback struct {
			Input    []string `json:"input"`
			Expected []string `json:"expected"`
		} `json:"capFeedback"`
	}
	readFixture(t, "placeholders.json", &fixture)
	require.NotEmpty(t, fixture.Mismatch)
	for _, item := range fixture.Mismatch {
		mismatch := FindJobCustomPlaceholderMismatch(item.SourceText, item.TranslatedText, item.Patterns, item.ApprovedText)
		require.Equal(t, item.Expected, mismatch, item.SourceText)
		if mismatch != nil {
			require.Equal(t, deref(item.Feedback), CustomPlaceholderFeedback(*mismatch))
		}
	}

	kept, rejected := PartitionPrefillsByCustomPlaceholders(
		map[string]string{"a": "Hi %n%", "b": "Bye %n%", "c": "x"},
		map[string]string{"a": "Hallo %n%", "b": "Tschüss", "c": "y", "d": "z"},
		[]string{"a", "b", "c", "d"},
		fixture.Partition.Patterns,
	)
	require.Equal(t, fixture.Partition.Kept, kept)
	require.Equal(t, fixture.Partition.RejectedKeys, rejected)

	for _, join := range fixture.Joins {
		parts := make([]string, len(join.Parts))
		for i, part := range join.Parts {
			parts[i] = deref(part)
		}
		require.Equal(t, deref(join.Expected), JoinInstructions(parts...))
	}
	require.Equal(t, fixture.CapFeedback.Expected, CapFeedback(fixture.CapFeedback.Input))
}

func fixtureGlossary(t *testing.T) []GlossaryTerm {
	var fixtures []promptFixture
	readFixture(t, "prompts.json", &fixtures)
	return fixtures[0].Context.GlossaryTerms
}

func TestGoldenValidation(t *testing.T) {
	glossary := fixtureGlossary(t)
	var fixtures []struct {
		SourceText     string            `json:"sourceText"`
		TranslatedText string            `json:"translatedText"`
		Locale         string            `json:"locale"`
		LocaleTerms    []GlossaryTerm    `json:"localeTerms"`
		Expected       []GlossaryFailure `json:"expected"`
		Feedback       []string          `json:"feedback"`
	}
	readFixture(t, "validation.json", &fixtures)
	require.NotEmpty(t, fixtures)
	for _, fixture := range fixtures {
		terms := TermsForTargetLocale(glossary, fixture.Locale)
		if len(fixture.LocaleTerms) == 0 {
			require.Empty(t, terms)
		} else {
			require.Equal(t, fixture.LocaleTerms, terms)
		}
		failures := ValidateGlossaryTerms(fixture.SourceText, fixture.TranslatedText, terms)
		require.Equal(t, fixture.Expected, failures, fixture.SourceText+" / "+fixture.TranslatedText)
		feedback := []string{}
		for _, failure := range failures {
			feedback = append(feedback, GlossaryFailureFeedback(failure))
		}
		require.Equal(t, fixture.Feedback, feedback)
	}
}

func TestGoldenReview(t *testing.T) {
	var fixture struct {
		Checks []struct {
			Input struct {
				Locale              string         `json:"locale"`
				SourceText          string         `json:"sourceText"`
				TranslatedText      string         `json:"translatedText"`
				GlossaryRetried     bool           `json:"glossaryRetried"`
				ApprovedText        *string        `json:"approvedText"`
				GlossaryTerms       []GlossaryTerm `json:"glossaryTerms"`
				PlaceholderPatterns []string       `json:"placeholderPatterns"`
				StrictTerminology   bool           `json:"strictTerminology"`
			} `json:"input"`
			Expected AnswerCheck `json:"expected"`
		} `json:"checks"`
		Batch struct {
			Rows  []AnswerRow `json:"rows"`
			Cases []struct {
				FinalRound        bool         `json:"finalRound"`
				StrictTerminology bool         `json:"strictTerminology"`
				Expected          ReviewResult `json:"expected"`
			} `json:"cases"`
		} `json:"batch"`
	}
	readFixture(t, "review.json", &fixture)
	require.NotEmpty(t, fixture.Checks)
	glossary := fixtureGlossary(t)
	for _, check := range fixture.Checks {
		input := check.Input
		require.Equal(t, check.Expected, CheckAnswer(AnswerInput{
			Locale: input.Locale, SourceText: input.SourceText, TranslatedText: input.TranslatedText,
			GlossaryRetried: input.GlossaryRetried, ApprovedText: input.ApprovedText, GlossaryTerms: input.GlossaryTerms,
			PlaceholderPatterns: input.PlaceholderPatterns, StrictTerminology: input.StrictTerminology,
		}), input.SourceText)
	}
	var patterns []string
	for _, check := range fixture.Checks {
		patterns = check.Input.PlaceholderPatterns
	}
	require.NotEmpty(t, fixture.Batch.Cases)
	for _, batch := range fixture.Batch.Cases {
		require.Equal(t, batch.Expected, ReviewAnswers(fixture.Batch.Rows, batch.FinalRound, glossary, patterns, batch.StrictTerminology))
	}
}

func TestGoldenGuidelines(t *testing.T) {
	var fixtures []struct {
		Name     string                  `json:"name"`
		MaxChars *int                    `json:"maxChars"`
		Result   GuidelineRetrieveResult `json:"result"`
		Expected FormattedGuidelines     `json:"expected"`
	}
	readFixture(t, "guidelines.json", &fixtures)
	require.NotEmpty(t, fixtures)
	for _, fixture := range fixtures {
		t.Run(fixture.Name, func(t *testing.T) {
			maxChars := GuidelinesContextMaxLength
			if fixture.MaxChars != nil {
				maxChars = *fixture.MaxChars
			}
			require.Equal(t, fixture.Expected, FormatUploadedGuidelines(fixture.Result, maxChars))
		})
	}
}

func TestGoldenGlossaryFlatten(t *testing.T) {
	var fixtures []struct {
		Name             string             `json:"name"`
		Concepts         []Concept          `json:"concepts"`
		SourceLocale     string             `json:"sourceLocale"`
		TargetLocales    []string           `json:"targetLocales"`
		GlossaryPriority map[string]int     `json:"glossaryPriority"`
		Expected         []GlossaryTermPair `json:"expected"`
	}
	readFixture(t, "glossary-flatten.json", &fixtures)
	require.NotEmpty(t, fixtures)
	for _, fixture := range fixtures {
		t.Run(fixture.Name, func(t *testing.T) {
			require.Equal(t, fixture.Expected, FlattenConceptPairs(fixture.Concepts, fixture.SourceLocale, fixture.TargetLocales, fixture.GlossaryPriority))
		})
	}
}

func TestGoldenSourceFilter(t *testing.T) {
	var fixtures []struct {
		Term     GlossaryTerm `json:"term"`
		Source   string       `json:"source"`
		Expected bool         `json:"expected"`
	}
	readFixture(t, "source-filter.json", &fixtures)
	require.NotEmpty(t, fixtures)
	for _, fixture := range fixtures {
		require.Equal(t, fixture.Expected, SourceContainsTerm(fixture.Source, fixture.Term.SourceTerm, fixture.Term.CaseSensitive, fixture.Term.ExactFormOnly), fixture.Term.SourceTerm)
	}
}
