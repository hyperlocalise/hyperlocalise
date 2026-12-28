package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

func TestEditorCatReplaceMatcher(t *testing.T) {
	for _, tc := range []struct {
		name, find, replace, text, want string
		matchCase, wholeWord, regex     bool
		count                           int
	}{
		{name: "literal ignores case by default", find: "acme", replace: "Nova", text: "Acme and ACME", want: "Nova and Nova", count: 2},
		{name: "match case", find: "Acme", replace: "Nova", text: "Acme and ACME", want: "Nova and ACME", matchCase: true, count: 1},
		{name: "literal treats regex characters as text", find: "a.c", replace: "x", text: "abc a.c", want: "abc x", count: 1},
		{name: "literal keeps dollar signs", find: "price", replace: "$1", text: "price", want: "$1", count: 1},
		{name: "whole word", find: "cat", replace: "dog", text: "cat catalog cat_x (cat)", want: "dog catalog cat_x (dog)", wholeWord: true, count: 2},
		{name: "whole word in another script", find: "кот", replace: "пёс", text: "кот котик", want: "пёс котик", wholeWord: true, count: 1},
		{name: "regex groups", find: `(\d+) items`, replace: "$1 things", text: "3 items, 10 items", want: "3 things, 10 things", regex: true, count: 2},
		{name: "regex group before letters", find: `(\d+) items`, replace: "$1x", text: "3 items", want: "3x", regex: true, count: 1},
		{name: "regex whole match and dollar", find: `\d+`, replace: "$$$&", text: "costs 5", want: "costs $5", regex: true, count: 1},
		{name: "regex named group", find: `(?P<n>\d+)`, replace: "#${n}", text: "a 7", want: "a #7", regex: true, count: 1},
		{name: "long non-Latin find", find: "日本語", replace: "にほんご", text: "日本語です", want: "にほんごです", count: 1},
		{name: "regex skips empty matches", find: `x*`, replace: "-", text: "axb", want: "a-b", regex: true, count: 1},
		{name: "no match", find: "zzz", replace: "y", text: "abc", want: "abc", count: 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			matcher, err := newEditorCatReplaceMatcher(tc.find, tc.replace, tc.matchCase, tc.wholeWord, tc.regex)
			require.NoError(t, err)
			got, count := matcher.apply(tc.text)
			require.Equal(t, tc.want, got)
			require.Equal(t, tc.count, count)
		})
	}
}

func TestEditorCatReplaceMatcherRejectsBadPatterns(t *testing.T) {
	_, err := newEditorCatReplaceMatcher("", "x", false, false, false)
	require.Error(t, err)
	// Limits count characters, so a long find in a non-Latin script still fits.
	_, err = newEditorCatReplaceMatcher(strings.Repeat("日", editorCatReplaceMaxFindRunes), "x", false, false, false)
	require.NoError(t, err)
	_, err = newEditorCatReplaceMatcher(strings.Repeat("日", editorCatReplaceMaxFindRunes+1), "x", false, false, false)
	require.Error(t, err)
	_, err = newEditorCatReplaceMatcher("(", "x", false, false, true)
	var failure *editorCatError
	require.ErrorAs(t, err, &failure)
	require.Equal(t, "invalid_find_pattern", failure.Code)
}

func TestEditorCatReplaceBreaksFormat(t *testing.T) {
	c := editorCatReplaceCandidate{sourceText: "Hello {name}", sourcePath: "a.json", messageFormat: "icu"}
	before := c.validation("Bonjour {name}", "fr")
	require.True(t, editorCatReplaceBreaksFormat(before, c.validation("Bonjour {nom}", "fr")))
	require.False(t, editorCatReplaceBreaksFormat(before, c.validation("Salut {name}", "fr")))
	broken := c.validation("Bonjour {nom}", "fr")
	require.False(t, editorCatReplaceBreaksFormat(broken, c.validation("Salut {nom}", "fr")), "a check that already fails is not the replace's doing")
}

type editorCatReplacePreviewResponse struct {
	Matches          []editorCatReplaceMatch `json:"matches"`
	StringCount      int                     `json:"stringCount"`
	MatchCount       int                     `json:"matchCount"`
	ReplaceableCount int                     `json:"replaceableCount"`
	Skipped          editorCatReplaceSkipped `json:"skipped"`
	CanReplace       bool                    `json:"canReplace"`
	Truncated        bool                    `json:"truncated"`
}

type editorCatReplaceApplyResponse struct {
	OperationID    string                         `json:"operationId"`
	ReplacedCount  int                            `json:"replacedCount"`
	UnchangedCount int                            `json:"unchangedCount"`
	Skipped        editorCatReplaceSkipped        `json:"skipped"`
	Translations   []editorCatReplacedTranslation `json:"translations"`
}

func TestEditorCatReplacePreviewAndApply(t *testing.T) {
	// A developer edits but does not approve, so the approved string is left alone.
	api, scope := editorCatTestAPI(t, "developer")
	fileA := mustEditorCatSourceFile(t, scope, "a.json")
	fileB := mustEditorCatSourceFile(t, scope, "b.json")
	plain := mustEditorCatKey(t, scope, fileA, "plain", "Acme app")
	twice := mustEditorCatKey(t, scope, fileA, "twice", "Acme and Acme")
	locked := mustEditorCatKey(t, scope, fileA, "locked", "Acme locked")
	hidden := mustEditorCatKey(t, scope, fileA, "hidden", "Acme hidden")
	approved := mustEditorCatKey(t, scope, fileA, "approved", "Acme approved")
	other := mustEditorCatKey(t, scope, fileB, "other", "Acme elsewhere")
	mustEditorCatTranslation(t, scope, plain, "fr", "Appli Acme", "draft")
	mustEditorCatTranslation(t, scope, twice, "fr", "Acme et Acme", "draft")
	mustEditorCatTranslation(t, scope, locked, "fr", "Acme verrouillé", "draft")
	mustEditorCatTranslation(t, scope, hidden, "fr", "Acme masqué", "draft")
	mustEditorCatTranslation(t, scope, approved, "fr", "Acme approuvé", "approved")
	mustEditorCatTranslation(t, scope, other, "fr", "Acme ailleurs", "draft")
	_, err := scope.Pool.Exec(t.Context(), `insert into project_cat_segment_locks(organization_id,project_id,target_locale,external_string_id,locked_by_user_id) values($1,$2,'fr',$3,$4)`, scope.OrganizationID, scope.ProjectID, locked, scope.UserID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true where id=$1`, hidden)
	require.NoError(t, err)

	replacePath := editorCatPathFor(scope, "/files/detail/cat/replace")
	preview := func(body string) editorCatReplacePreviewResponse {
		t.Helper()
		rec := editorCatRequestScope(api, scope, http.MethodPost, replacePath+"/preview", body)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var response editorCatReplacePreviewResponse
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &response))
		return response
	}

	matchAny := preview(`{"sourcePath":"*","targetLocale":"fr","find":"Acme","queueFilter":"reviewed","queueAdvanced":"{\"match\":\"any\",\"visibility\":\"hidden\"}"}`)
	require.Equal(t, 2, matchAny.StringCount, "the approved and the hidden string")

	fileScope := preview(`{"sourcePath":"a.json","targetLocale":"fr","find":"Acme","replace":"Nova"}`)
	require.True(t, fileScope.CanReplace)
	require.Equal(t, 5, fileScope.StringCount)
	require.Equal(t, 6, fileScope.MatchCount)
	require.Equal(t, 2, fileScope.ReplaceableCount)
	require.Equal(t, editorCatReplaceSkipped{Locked: 1, Hidden: 1, Approved: 1}, fileScope.Skipped)
	for _, match := range fileScope.Matches {
		if match.ExternalStringID == twice {
			require.Equal(t, 2, match.MatchCount)
			require.Equal(t, "Nova et Nova", *match.ReplacedText)
		}
	}

	allFiles := preview(`{"sourcePath":"*","targetLocale":"fr","find":"Acme","replace":"Nova"}`)
	require.Equal(t, 6, allFiles.StringCount)

	filtered := preview(`{"sourcePath":"*","targetLocale":"fr","search":"elsewhere","find":"Acme","replace":"Nova"}`)
	require.Equal(t, 1, filtered.StringCount)
	require.Equal(t, other, filtered.Matches[0].ExternalStringID)

	source := preview(`{"sourcePath":"a.json","targetLocale":"fr","find":"and","replace":"","in":"source","wholeWord":true}`)
	require.False(t, source.CanReplace)
	require.Equal(t, 1, source.StringCount)
	require.Nil(t, source.Matches[0].ReplacedText)

	// A string outside the scope is not written, even when named.
	body := `{"sourcePath":"a.json","targetLocale":"fr","find":"Acme","replace":"Nova","externalStringIds":["` +
		plain + `","` + twice + `","` + locked + `","` + hidden + `","` + approved + `","` + other + `"]}`
	rec := editorCatRequestScope(api, scope, http.MethodPost, replacePath, body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var applied editorCatReplaceApplyResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &applied))
	require.Equal(t, 2, applied.ReplacedCount)
	require.Equal(t, 1, applied.UnchangedCount)
	require.Equal(t, editorCatReplaceSkipped{Locked: 1, Hidden: 1, Approved: 1}, applied.Skipped)
	require.NotEmpty(t, applied.OperationID)
	require.Len(t, applied.Translations, 2)

	textOf := func(id string) string {
		var text string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text from project_translations where translation_key_id=$1 and target_locale='fr'`, id).Scan(&text))
		return text
	}
	require.Equal(t, "Appli Nova", textOf(plain))
	require.Equal(t, "Nova et Nova", textOf(twice))
	require.Equal(t, "Acme verrouillé", textOf(locked))
	require.Equal(t, "Acme masqué", textOf(hidden))
	require.Equal(t, "Acme approuvé", textOf(approved))
	require.Equal(t, "Acme ailleurs", textOf(other))

	var revisions, activities int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translation_revisions where operation_id=$1`, applied.OperationID).Scan(&revisions))
	require.Equal(t, 2, revisions)
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from organization_activity_events where event_type='string_segment_translation_updated' and payload->>'operationId'=$1`, applied.OperationID).Scan(&activities))
	require.Equal(t, 2, activities)
	var counted, listed int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) filter (where payload->>'operationMemberCount'='2'), count(*) filter (where payload ? 'operationMemberIds') from organization_activity_events where payload->>'operationId'=$1`, applied.OperationID).Scan(&counted, &listed))
	require.Equal(t, 2, counted)
	require.Zero(t, listed)

	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/operations/"+applied.OperationID+"/undo"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "Appli Acme", textOf(plain))
	require.Equal(t, "Acme et Acme", textOf(twice))
}

func TestEditorCatReplaceKeepsPlaceholders(t *testing.T) {
	api, scope := editorCatTestAPI(t, "localization_manager")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	key := mustEditorCatKey(t, scope, file, "greeting", "Hello {name}")
	mustEditorCatTranslation(t, scope, key, "fr", "Bonjour {name}", "draft")

	body := `{"sourcePath":"a.json","targetLocale":"fr","find":"name","replace":"nom","externalStringIds":["` + key + `"]}`
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/replace"), body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var applied editorCatReplaceApplyResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &applied))
	require.Equal(t, 0, applied.ReplacedCount)
	require.Equal(t, 1, applied.Skipped.Qa)
}

func TestEditorCatReplaceNextStatus(t *testing.T) {
	require.Equal(t, "approved", editorCatReplaceNextStatus("approved"))
	for _, status := range []string{"draft", "needs_review", "rejected", ""} {
		require.Equal(t, "draft", editorCatReplaceNextStatus(status), status)
	}
}

func TestEditorCatReplaceKeepsApprovalForApprovers(t *testing.T) {
	// A localization manager may approve, so an approved string stays approved after a replace
	// and the manager becomes its reviewer. A draft is still written as a draft.
	api, scope := editorCatTestAPI(t, "localization_manager")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	approved := mustEditorCatKey(t, scope, file, "approved", "Acme approved")
	draft := mustEditorCatKey(t, scope, file, "draft", "Acme draft")
	mustEditorCatTranslation(t, scope, approved, "fr", "Acme approuvé", "approved")
	mustEditorCatTranslation(t, scope, draft, "fr", "Acme brouillon", "draft")

	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/replace/preview"),
		`{"sourcePath":"a.json","targetLocale":"fr","find":"Acme","replace":"Nova"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var preview editorCatReplacePreviewResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &preview))
	require.Equal(t, 2, preview.ReplaceableCount)
	require.Equal(t, editorCatReplaceSkipped{}, preview.Skipped)

	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/replace"),
		`{"sourcePath":"a.json","targetLocale":"fr","find":"Acme","replace":"Nova","externalStringIds":["`+approved+`","`+draft+`"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var applied editorCatReplaceApplyResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &applied))
	require.Equal(t, 2, applied.ReplacedCount)
	statuses := map[string]string{}
	for _, written := range applied.Translations {
		statuses[written.ExternalStringID] = written.Translation.Status
		require.Equal(t, written.Translation.Status == "approved", written.Translation.IsApproved)
	}
	require.Equal(t, map[string]string{approved: "approved", draft: "draft"}, statuses)

	rowOf := func(id string) (text, status string, reviewedBy *string) {
		t.Helper()
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`select text, status, reviewed_by_user_id::text from project_translations where translation_key_id=$1 and target_locale='fr'`, id).
			Scan(&text, &status, &reviewedBy))
		return text, status, reviewedBy
	}
	text, status, reviewedBy := rowOf(approved)
	require.Equal(t, "Nova approuvé", text)
	require.Equal(t, "approved", status)
	require.NotNil(t, reviewedBy)
	require.Equal(t, scope.UserID, *reviewedBy)
	text, status, reviewedBy = rowOf(draft)
	require.Equal(t, "Nova brouillon", text)
	require.Equal(t, "draft", status)
	require.Nil(t, reviewedBy)

	var nextStatus string
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select payload->>'nextStatus' from organization_activity_events where event_type='string_segment_translation_updated' and payload->>'segmentId'=$1`, approved).
		Scan(&nextStatus))
	require.Equal(t, "approved", nextStatus)
}

func TestEditorCatReplaceSkipsApprovedTextThatCannotBeApproved(t *testing.T) {
	// The save and status routes refuse to approve these results, so a replace leaves the approved
	// strings alone. A draft may still have a blank form.
	api, scope := editorCatTestAPI(t, "localization_manager")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	source := "{count, plural, one {An item} other {Items}}"
	target := "{count, plural, one {Ein Element} other {Elemente}}"
	approved := mustEditorCatKey(t, scope, file, "approved", source)
	draft := mustEditorCatKey(t, scope, file, "draft", source)
	whole := mustEditorCatKey(t, scope, file, "whole", "Items")
	mustEditorCatTranslation(t, scope, approved, "de", target, "approved")
	mustEditorCatTranslation(t, scope, draft, "de", target, "draft")
	mustEditorCatTranslation(t, scope, whole, "de", "Elemente", "approved")

	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/replace/preview"),
		`{"sourcePath":"a.json","targetLocale":"de","find":"Elemente","replace":""}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var preview editorCatReplacePreviewResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &preview))
	require.Equal(t, 1, preview.ReplaceableCount)
	require.Equal(t, editorCatReplaceSkipped{Qa: 2}, preview.Skipped)

	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/replace"),
		`{"sourcePath":"a.json","targetLocale":"de","find":"Elemente","replace":"","externalStringIds":["`+approved+`","`+draft+`","`+whole+`"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var applied editorCatReplaceApplyResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &applied))
	require.Equal(t, 1, applied.ReplacedCount)
	require.Equal(t, editorCatReplaceSkipped{Qa: 2}, applied.Skipped)
	require.Equal(t, draft, applied.Translations[0].ExternalStringID)

	for id, want := range map[string]string{approved: target, whole: "Elemente"} {
		var text, status string
		require.NoError(t, scope.Pool.QueryRow(t.Context(),
			`select text, status from project_translations where translation_key_id=$1 and target_locale='de'`, id).Scan(&text, &status))
		require.Equal(t, want, text)
		require.Equal(t, "approved", status)
	}
}

func TestEditorCatReplaceUpdatesMemoryForApprovedStrings(t *testing.T) {
	api, scope := editorCatTestAPI(t, "localization_manager")
	_, err := scope.Pool.Exec(t.Context(), `update projects set source_locale='en' where id=$1`, scope.ProjectID)
	require.NoError(t, err)
	file := mustEditorCatSourceFile(t, scope, "a.json")
	approved := mustEditorCatKey(t, scope, file, "approved", "Acme approved")
	draft := mustEditorCatKey(t, scope, file, "draft", "Acme draft")
	mustEditorCatTranslation(t, scope, draft, "fr", "Acme brouillon", "draft")
	memory := seedApprovalMemory(t, scope, "Replace", "active", 0, true)

	// Approve through the editor, so the memory holds the old text.
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"),
		`{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"`+approved+`","text":"Acme approuvé","approve":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	targets := func() []string {
		t.Helper()
		rows, err := scope.Pool.Query(t.Context(), `select target_text from memory_entries where memory_id=$1 order by target_text`, memory)
		require.NoError(t, err)
		texts, err := pgx.CollectRows(rows, pgx.RowTo[string])
		require.NoError(t, err)
		return texts
	}
	require.Equal(t, []string{"Acme approuvé"}, targets())

	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/replace"),
		`{"sourcePath":"a.json","targetLocale":"fr","find":"Acme","replace":"Nova","externalStringIds":["`+approved+`","`+draft+`"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	// The old text is gone, and the draft stays out of the memory.
	require.Equal(t, []string{"Nova approuvé"}, targets())
}

func TestEditorCatReplaceRequiresEditRole(t *testing.T) {
	api, scope := editorCatTestAPI(t, "member")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	key := mustEditorCatKey(t, scope, file, "plain", "Acme")
	mustEditorCatTranslation(t, scope, key, "fr", "Acme", "draft")

	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/replace/preview"),
		`{"sourcePath":"a.json","targetLocale":"fr","find":"Acme","replace":"Nova"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var preview editorCatReplacePreviewResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &preview))
	require.False(t, preview.CanReplace)
	require.Equal(t, 1, preview.StringCount)

	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/replace"),
		`{"sourcePath":"a.json","targetLocale":"fr","find":"Acme","replace":"Nova","externalStringIds":["`+key+`"]}`)
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
}

func TestEditorCatReplaceRefusesTranslators(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	key := mustEditorCatKey(t, scope, file, "plain", "Acme")
	mustEditorCatTranslation(t, scope, key, "fr", "Acme", "draft")
	// An open task on the string does not open find and replace to a translator.
	editorCatGiveTask(t, scope, "fr")

	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/replace/preview"),
		`{"sourcePath":"a.json","targetLocale":"fr","find":"Acme","replace":"Nova"}`)
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())

	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/replace"),
		`{"sourcePath":"a.json","targetLocale":"fr","find":"Acme","replace":"Nova","externalStringIds":["`+key+`"]}`)
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())

	var text string
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select text from project_translations where translation_key_id=$1 and target_locale='fr'`, key).Scan(&text))
	require.Equal(t, "Acme", text)
}

func TestRoleCanFindReplace(t *testing.T) {
	for _, role := range []string{"admin", "localization_manager", "developer", "reviewer", "member"} {
		require.True(t, roleCanFindReplace(role), role)
	}
	require.False(t, roleCanFindReplace("translator"))
}
