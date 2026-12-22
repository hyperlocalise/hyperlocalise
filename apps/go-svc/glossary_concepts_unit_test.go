package main

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestGlossaryEmptyToNilAndListConcepts(t *testing.T) {
	empty := ""
	require.Nil(t, emptyToNil(&empty))
	value := "  trimmed  "
	got := emptyToNil(&value)
	require.NotNil(t, got)
	require.Equal(t, "trimmed", *got)

	api := &glossaryAPI{pool: &scriptPool{}}
	out, status, err := api.listConcepts(context.Background(), glossaryRecord{ID: "g1", Source: "external_tms"})
	require.NoError(t, err)
	require.Equal(t, 200, status)
	require.Equal(t, 0, out.(map[string]any)["total"])

	now := time.Now().UTC()
	conceptID := uuid.NewString()
	pool := &scriptPool{steps: []dbStep{
		{op: opQueryRow, scan: []any{conceptID, "g1", "Checkout", "", "Payment", true, "", nil, nil, "approved", 1, now, now}},
		{op: opQuery, table: [][]any{}},
	}}
	api.pool = pool
	_, status, err = api.getConcept(context.Background(), glossaryRecord{ID: "g1", Source: "native", SourceLocale: "en-US"}, conceptID, true)
	require.NoError(t, err)
	require.Equal(t, 200, status)

	_, _, err = api.getConcept(context.Background(), glossaryRecord{ID: "g1", Source: "unsupported"}, conceptID, true)
	require.EqualError(t, err, "glossary_not_found")
}

func TestScanGlossaryConceptAndTerm(t *testing.T) {
	now := time.Now().UTC()
	url := "https://example.com"
	pronunciation := "check out"
	concept, err := scanGlossaryConcept(scriptScanRow{values: []any{
		uuid.NewString(), "g1", "Checkout", "Commerce", "Payment", true, "note", &url, nil, "approved", 1, now, now,
	}})
	require.NoError(t, err)
	require.Equal(t, "Checkout", concept.PrimaryTerm)
	require.Empty(t, concept.Terms)

	term, err := scanGlossaryTerm(scriptScanRow{values: []any{
		uuid.NewString(), "g1", concept.ID, "en-US", "Checkout", "desc", "note", "noun", nil, nil, nil, nil, &pronunciation, "preferred", false, true, false, "manual", "approved", 1, now, now,
	}}, "en-US")
	require.NoError(t, err)
	require.True(t, term.IsPrimary)
	require.Equal(t, "check out", *term.Pronunciation)
}

func TestGlossaryPronunciationInput(t *testing.T) {
	got, err := glossaryPronunciationInput(nil)
	require.NoError(t, err)
	require.Nil(t, got)

	empty := "  "
	got, err = glossaryPronunciationInput(&empty)
	require.NoError(t, err)
	require.NotNil(t, got)
	require.Empty(t, *got)

	value := "  eye-ris  "
	got, err = glossaryPronunciationInput(&value)
	require.NoError(t, err)
	require.Equal(t, "eye-ris", *got)

	tooLong := strings.Repeat("a", glossaryMaxPronunciation+1)
	_, err = glossaryPronunciationInput(&tooLong)
	require.EqualError(t, err, "invalid_glossary_payload")
}

func TestValidateGlossaryTermEnums(t *testing.T) {
	str := func(value string) *string { return &value }
	nullable := func(value string) glossaryNullableString {
		return glossaryNullableString{Set: true, Value: &value}
	}

	valid := []glossaryConceptTermInput{
		{},
		{Status: str("preferred"), PartOfSpeech: str("proper noun"), Gender: nullable("feminine"), TermType: nullable("full form")},
		{PartOfSpeech: str(""), Gender: nullable(""), TermType: nullable("")},
		{Gender: glossaryNullableString{Set: true}, TermType: glossaryNullableString{Set: true}},
	}
	for _, term := range valid {
		require.NoError(t, validateGlossaryTermEnums(term))
	}

	invalid := map[string]glossaryConceptTermInput{
		"unknown status":         {Status: str("deprecated")},
		"capitalised status":     {Status: str("Preferred")},
		"empty status":           {Status: str("")},
		"unknown part of speech": {PartOfSpeech: str("Noun")},
		"unknown gender":         {Gender: nullable("male")},
		"unknown term type":      {TermType: nullable("fullForm")},
	}
	for name, term := range invalid {
		t.Run(name, func(t *testing.T) {
			requireGlossaryFailure(t, validateGlossaryTermEnums(term), 400, "invalid_glossary_payload")
		})
	}
}

func TestChangedGlossaryTermEnumsSkipsHeldValues(t *testing.T) {
	legacy := "Noun"
	termType := "fullForm"
	existing := glossaryConceptTermRecord{Status: "Preferred", PartOfSpeech: legacy, TermType: &termType}
	input := glossaryConceptTermInput{
		Status:       &existing.Status,
		PartOfSpeech: &legacy,
		TermType:     glossaryNullableString{Set: true, Value: &termType},
	}
	require.NoError(t, validateGlossaryTermEnums(changedGlossaryTermEnums(existing, input)))

	deprecated := "deprecated"
	input.Status = &deprecated
	requireGlossaryFailure(t, validateGlossaryTermEnums(changedGlossaryTermEnums(existing, input)), 400, "invalid_glossary_payload")
}
