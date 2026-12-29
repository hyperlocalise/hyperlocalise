package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
	"github.com/stretchr/testify/require"
)

func TestEditorCatTargetsRectangle(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Bonjour", "approved")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/targets"),
		`{"segments":[{"externalStringId":"`+keyID+`","sourcePath":"a.json"}],"targetLocales":["fr","de"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Targets []editorCatTargetRow `json:"targets"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Len(t, body.Targets, 1)
	require.Equal(t, "Bonjour", body.Targets[0].Targets["fr"].Text)
	require.True(t, body.Targets[0].Targets["fr"].IsApproved)
	require.NotNil(t, body.Targets[0].Targets["fr"].Version, "the base version for the next save")
	require.EqualValues(t, 1, *body.Targets[0].Targets["fr"].Version)
	require.Nil(t, body.Targets[0].Targets["de"])
}

func TestEditorCatTargetsMarkdownKeys(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "docs/intro.md")
	keyID := mustEditorCatKey(t, scope, fileID, "md.Heading[0]", "Intro")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Intro FR", "approved")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/targets"),
		`{"segments":[{"externalStringId":"`+keyID+`","sourcePath":"docs/intro.md"}],"targetLocales":["fr"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Targets []editorCatTargetRow `json:"targets"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "Intro FR", body.Targets[0].Targets["fr"].Text)
}

func TestEditorCatTargetsMarkdownWholeFile(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "docs/intro.md")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/targets"),
		`{"segments":[{"externalStringId":"`+fileID+`","sourcePath":"docs/intro.md"}],"targetLocales":["fr"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Targets []editorCatTargetRow `json:"targets"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Len(t, body.Targets, 1)
	require.Nil(t, body.Targets[0].Targets["fr"])
}

func TestEditorCatTargetsMarkdownWholeFileVariant(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "docs/intro.md")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_image_variants (
            organization_id, project_id, repository_source_file_id, source_path, target_locale, status
        ) values ($1, $2, $3, 'docs/intro.md', 'fr', 'approved')`,
		scope.OrganizationID, scope.ProjectID, fileID)
	require.NoError(t, err)
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/targets"),
		`{"segments":[{"externalStringId":"`+fileID+`","sourcePath":"docs/intro.md"}],"targetLocales":["fr"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Targets []editorCatTargetRow `json:"targets"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "document", *body.Targets[0].Targets["fr"].ContentKind)
	require.True(t, body.Targets[0].Targets["fr"].IsApproved)
}

func TestEditorCatTargetsMarkdownKeyAndWholeFile(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "docs/intro.md")
	keyID := mustEditorCatKey(t, scope, fileID, "md.Heading[0]", "Intro")
	mustEditorCatTranslation(t, scope, keyID, "fr", "Intro FR", "approved")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/targets"),
		`{"segments":[{"externalStringId":"`+keyID+`","sourcePath":"docs/intro.md"},{"externalStringId":"`+fileID+`","sourcePath":"docs/intro.md"}],"targetLocales":["fr"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Targets []editorCatTargetRow `json:"targets"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Len(t, body.Targets, 2)
	require.Equal(t, "Intro FR", body.Targets[0].Targets["fr"].Text)
	require.Nil(t, body.Targets[1].Targets["fr"])
}

func TestEditorCatTargetsUnknownMarkdownID(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	mustEditorCatSourceFile(t, scope, "docs/intro.md")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/targets"),
		`{"segments":[{"externalStringId":"`+testEditorCatKeyID+`","sourcePath":"docs/intro.md"}],"targetLocales":["fr"]}`)
	require.Equal(t, http.StatusNotFound, rec.Code)
}

func TestEditorCatTargetsInaccessibleKey(t *testing.T) {
	api, scope := editorCatTestAPI(t, "member")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/targets"),
		`{"segments":[{"externalStringId":"`+testEditorCatKeyID+`","sourcePath":"a.json"}],"targetLocales":["fr"]}`)
	require.Equal(t, http.StatusNotFound, rec.Code)
}

func TestEditorCatTargetsValidation(t *testing.T) {
	validSegment := editorCatTargetIdentity{ExternalStringID: testEditorCatKeyID, SourcePath: "a.json"}
	for _, tc := range []struct {
		name string
		body editorCatTargetsBody
	}{
		{"empty", editorCatTargetsBody{}},
		{"duplicate locale", editorCatTargetsBody{Segments: []editorCatTargetIdentity{validSegment}, TargetLocales: []string{"fr", "fr"}}},
		{"duplicate segment", editorCatTargetsBody{
			Segments:      []editorCatTargetIdentity{validSegment, {testEditorCatKeyID, "a.json"}},
			TargetLocales: []string{"fr"},
		}},
		{"invalid key", editorCatTargetsBody{Segments: []editorCatTargetIdentity{{"not-uuid", "a.json"}}, TargetLocales: []string{"fr"}}},
		{"blank key", editorCatTargetsBody{Segments: []editorCatTargetIdentity{{"  ", "a.json"}}, TargetLocales: []string{"fr"}}},
		{"blank path", editorCatTargetsBody{Segments: []editorCatTargetIdentity{{testEditorCatKeyID, "  "}}, TargetLocales: []string{"fr"}}},
		{"long locale", editorCatTargetsBody{Segments: []editorCatTargetIdentity{validSegment}, TargetLocales: []string{strings.Repeat("x", 33)}}},
		{"too many locales", editorCatTargetsBody{
			Segments:      []editorCatTargetIdentity{validSegment},
			TargetLocales: []string{"a", "b", "c", "d", "e", "f", "g", "h", "i"},
		}},
		{"too many segments", editorCatTargetsBody{Segments: make([]editorCatTargetIdentity, 51), TargetLocales: []string{"fr"}}},
		{"too many cells", editorCatTargetsBody{Segments: make([]editorCatTargetIdentity, 50), TargetLocales: []string{"a", "b", "c", "d", "e"}}},
	} {
		t.Run(tc.name, func(t *testing.T) { require.Error(t, tc.body.validate()) })
	}

	segments := make([]editorCatTargetIdentity, 50)
	for i := range segments {
		segments[i] = editorCatTargetIdentity{
			ExternalStringID: fmt.Sprintf("bbbbbbbb-bbbb-4bbb-8bbb-%012d", i),
			SourcePath:       "a.json",
		}
	}
	for _, tc := range []struct {
		name string
		body editorCatTargetsBody
	}{
		{"text uuid", editorCatTargetsBody{Segments: []editorCatTargetIdentity{validSegment}, TargetLocales: []string{"fr"}}},
		{"trims padded identity", editorCatTargetsBody{
			Segments:      []editorCatTargetIdentity{{" " + testEditorCatKeyID + " ", " a.json "}},
			TargetLocales: []string{" fr "},
		}},
		{"whole-file binary id", editorCatTargetsBody{
			Segments:      []editorCatTargetIdentity{{"binary:hero.png", "hero.png"}},
			TargetLocales: []string{"fr"},
		}},
		{"exact cell budget", editorCatTargetsBody{Segments: segments, TargetLocales: []string{"a", "b", "c", "d"}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.NoError(t, tc.body.validate())
			require.Equal(t, strings.TrimSpace(tc.body.TargetLocales[0]), tc.body.TargetLocales[0])
		})
	}
}

type batchRecordingSpellChecker struct {
	calls int
	words []spellcheck.Word
	issue map[string]SpellingIssue
}

func (b *batchRecordingSpellChecker) Check(_ context.Context, _ string, words []spellcheck.Word) ([]SpellingIssue, error) {
	b.calls++
	b.words = append([]spellcheck.Word(nil), words...)
	var out []SpellingIssue
	for _, w := range words {
		if issue, ok := b.issue[w.Text]; ok {
			issue.Word = w
			out = append(out, issue)
		}
	}
	return out, nil
}

func TestEditorCatTargetsIncludeQa(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	spell := &batchRecordingSpellChecker{
		issue: map[string]SpellingIssue{
			"Bonjor": {Word: spellcheck.Word{Text: "Bonjor"}, Suggestions: []string{"Bonjour"}},
		},
	}
	api.spellChecker = spell

	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	k1 := mustEditorCatKey(t, scope, fileID, "greet", "Hello {name}")
	k2 := mustEditorCatKey(t, scope, fileID, "bye", "Goodbye")
	mustEditorCatTranslation(t, scope, k1, "fr", "Bonjor", "needs_review")
	mustEditorCatTranslation(t, scope, k2, "fr", "Au revoir Bonjor", "approved")

	// Without includeQa, qaChecks is omitted.
	recNoQa := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/targets"),
		`{"segments":[{"externalStringId":"`+k1+`","sourcePath":"a.json"}],"targetLocales":["fr"]}`)
	require.Equal(t, http.StatusOK, recNoQa.Code, recNoQa.Body.String())
	var bodyNoQa struct {
		Targets []editorCatTargetRow `json:"targets"`
	}
	require.NoError(t, json.Unmarshal(recNoQa.Body.Bytes(), &bodyNoQa))
	require.Empty(t, bodyNoQa.Targets[0].Targets["fr"].QaChecks)
	require.Equal(t, 0, spell.calls)

	// With includeQa, both rows get format + spelling checks in a single batched spellcheck call.
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/targets"),
		`{"segments":[{"externalStringId":"`+k1+`","sourcePath":"a.json"},{"externalStringId":"`+k2+`","sourcePath":"a.json"}],"targetLocales":["fr"],"includeQa":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Targets []editorCatTargetRow `json:"targets"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, 1, spell.calls, "spellcheck should run once per locale for the entire batch")

	t1 := body.Targets[0].Targets["fr"]
	require.NotEmpty(t, t1.QaChecks)
	var hasMissingPlaceholder, hasSpelling1 bool
	for _, c := range t1.QaChecks {
		if c.Category == "placeholder" && c.Status == "fail" {
			hasMissingPlaceholder = true
		}
		if c.Category == QA_MODE_SPELLING && c.Status == "warn" {
			hasSpelling1 = true
		}
	}
	require.True(t, hasMissingPlaceholder, "expected placeholder failure for missing {name}")
	require.True(t, hasSpelling1, "expected spelling warning for Bonjor")

	t2 := body.Targets[1].Targets["fr"]
	var hasSpelling2 bool
	for _, c := range t2.QaChecks {
		if c.Category == QA_MODE_SPELLING && c.Status == "warn" {
			hasSpelling2 = true
		}
	}
	require.True(t, hasSpelling2, "expected spelling warning for Bonjor on second row")
}

func TestEditorCatQueueIncludesTargetsWhenAsked(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	helloID := mustEditorCatKey(t, scope, fileID, "hello", "Hello")
	byeID := mustEditorCatKey(t, scope, fileID, "bye", "Bye")
	mustEditorCatTranslation(t, scope, helloID, "fr", "Bonjour", "approved")

	type queueBody struct {
		ContentEditorQueue struct {
			Segments []editorCatSegment   `json:"segments"`
			Targets  []editorCatTargetRow `json:"targets"`
		} `json:"contentEditorQueue"`
	}
	read := func(query string) queueBody {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodGet,
			editorCatPathFor(scope, "/files/detail/cat/queue?sourcePath=a.json&targetLocale=fr"+query), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body queueBody
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body
	}

	without := read("")
	require.Len(t, without.ContentEditorQueue.Segments, 2)
	require.Nil(t, without.ContentEditorQueue.Targets, "older clients get the same response")

	with := read("&includeTargets=true")
	require.Len(t, with.ContentEditorQueue.Targets, 2)
	byID := map[string]editorCatTargetRow{}
	for _, row := range with.ContentEditorQueue.Targets {
		require.Equal(t, "a.json", row.SourcePath)
		byID[row.ExternalStringID] = row
	}
	require.Equal(t, "Bonjour", byID[helloID].Targets["fr"].Text)
	require.Contains(t, byID[byeID].Targets, "fr")
	require.Nil(t, byID[byeID].Targets["fr"])
}

// ruleSpellChecker applies the shared rules over one word list.
type ruleSpellChecker struct{ known []string }

func (c ruleSpellChecker) Check(_ context.Context, locale string, words []spellcheck.Word) ([]SpellingIssue, error) {
	var issues []SpellingIssue
	for _, word := range words {
		correct, err := spellcheck.IsCorrect(locale, nil, word, func(_, text string) (bool, error) {
			return slices.Contains(c.known, text), nil
		})
		if err != nil {
			return nil, err
		}
		if !correct {
			issues = append(issues, SpellingIssue{Word: word})
		}
	}
	return issues, nil
}

// One batch holds the same word twice, and only one of the sources has it.
func TestEditorCatTargetsSpellingUsesEachSource(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	api.spellChecker = ruleSpellChecker{known: []string{"Ouvrir"}}

	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	withName := mustEditorCatKey(t, scope, fileID, "with", "Open Crowdin")
	withoutName := mustEditorCatKey(t, scope, fileID, "without", "Open")
	mustEditorCatTranslation(t, scope, withName, "fr", "Ouvrir Crowdin", "needs_review")
	mustEditorCatTranslation(t, scope, withoutName, "fr", "Ouvrir Crowdin", "needs_review")

	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/targets"),
		`{"segments":[{"externalStringId":"`+withName+`","sourcePath":"a.json"},{"externalStringId":"`+withoutName+`","sourcePath":"a.json"}],"targetLocales":["fr"],"includeQa":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Targets []editorCatTargetRow `json:"targets"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))

	flagged := make([][]string, len(body.Targets))
	for i, row := range body.Targets {
		for _, check := range row.Targets["fr"].QaChecks {
			if check.Category == QA_MODE_SPELLING {
				flagged[i] = append(flagged[i], check.RelatedTokens[0])
			}
		}
	}
	require.Equal(t, [][]string{nil, {"Crowdin"}}, flagged)
}

// What the project's glossary and instructions ask for is not stray text.
func TestEditorCatTargetsStrayTextAllowsWhatTheProjectAskedFor(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	_, err := scope.Pool.Exec(t.Context(), `update projects set translation_context = 'Write the city as 서울.', source_locale = 'en' where id = $1`, scope.ProjectID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
        with g as (
            insert into glossaries (organization_id, name, source_locale, source, status)
            values ($1, 'Brands', 'en', 'native', 'active') returning id
        ), attached as (
            insert into project_glossaries (organization_id, project_id, glossary_id, priority) select $1, $2, id, 1 from g
        ), c as (
            insert into glossary_concepts (glossary_id, primary_term) select id, 'Muji' from g returning id, glossary_id
        )
        insert into glossary_terms (glossary_id, concept_id, locale, term, source_term, target_term, review_status)
        select c.glossary_id, c.id, t.locale, t.term, t.term, t.term, 'approved'
        from c, (values ('en', 'Muji'), ('fr', '無印良品')) t(locale, term)`, scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)

	segments := make([]string, 0, 3)
	for key, text := range []string{"Acheter 無印良品", "Aller à 서울", "Charger 加载"} {
		id := mustEditorCatKey(t, scope, fileID, strconv.Itoa(key), "Hello")
		mustEditorCatTranslation(t, scope, id, "fr", text, "needs_review")
		segments = append(segments, `{"externalStringId":"`+id+`","sourcePath":"a.json"}`)
	}
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/targets"),
		`{"segments":[`+strings.Join(segments, ",")+`],"targetLocales":["fr"],"includeQa":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Targets []editorCatTargetRow `json:"targets"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	flagged := make([]bool, 0, 3)
	for _, row := range body.Targets {
		flagged = append(flagged, slices.ContainsFunc(row.Targets["fr"].QaChecks, func(check segmentvalidate.Check) bool {
			return check.ID == "qa-stray-text"
		}))
	}
	require.Equal(t, []bool{false, false, true}, flagged)
}
