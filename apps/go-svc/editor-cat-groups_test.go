package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

func TestEditorCatGroupIdentitySQLUsesProvidedAlias(t *testing.T) {
	require.Equal(t, strings.ReplaceAll(editorCatGroupIdentitySQL("k"), "k.", "rk."), editorCatGroupIdentitySQL("rk"))
}

func TestEditorCatGroupIdentitySQLAddsOfficeInlineTags(t *testing.T) {
	identity := editorCatGroupIdentitySQL("k")
	require.Contains(t, identity, "strpos(k.source_text, chr(30) || 'HLOXPH_') > 0")
	require.Contains(t, identity, "chr(31) || k.inline_tags::text")
}

// Office placeholders record only their position, so a bold label and an italic one have the
// same source text. Their inline tags keep them apart; runs that only differ invisibly were
// already folded by the parser, so their copies share tags and group.
func TestEditorCatGroupedQueueSeparatesOfficeStringsByInlineTags(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	// The group key does not depend on the file type; a text queue keeps the test off the
	// generated-file preview that Office queues also load.
	file := mustEditorCatSourceFile(t, scope, "faq.json")
	text := "\x1eHLOXPH_6F30_0\x1fProof of payment:\x1eHLOXPH_6330_1\x1f A screenshot of the transfer."
	bold := `{"HLOXPH_6F30_0": "<b>", "HLOXPH_6330_1": "</b>"}`
	italic := `{"HLOXPH_6F30_0": "<i>", "HLOXPH_6330_1": "</i>"}`
	for _, row := range []struct{ key, tags string }{
		{"word/document.xml#5", bold},
		{"word/document.xml#13", bold},
		{"word/document.xml#20", bold},
		{"word/document.xml#27", italic},
		// Ingested before inline tags were recorded: grouped by text alone, as before.
		{"word/document.xml#40", ""},
	} {
		id := mustEditorCatKey(t, scope, file, row.key, text)
		if row.tags != "" {
			_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set inline_tags=$1::jsonb where id=$2`, row.tags, id)
			require.NoError(t, err)
		}
	}
	mustEditorCatKey(t, scope, file, "word/document.xml#50", "Plain paragraph")
	mustEditorCatKey(t, scope, file, "word/document.xml#51", "Plain paragraph")

	queue := readGroupedCatQueue(t, api, scope, "sourcePath=faq.json")
	counts := map[string]int{}
	for _, segment := range queue.Segments {
		require.NotNil(t, segment.OccurrenceCount)
		counts[segment.Key] = *segment.OccurrenceCount
	}
	require.Equal(t, map[string]int{
		"word/document.xml#13": 3,
		"word/document.xml#27": 1,
		"word/document.xml#40": 1,
		"word/document.xml#50": 2,
	}, counts)
}

// A paragraph repeated in a Word file is one row when merged, and saving it writes every copy
// in the file with the same formatting. A copy whose label is italic is a different string, a
// copy in another file is outside the scope, and an individual save writes one copy only.
func TestEditorCatGroupedSaveReachesEveryCopyOfAnOfficeParagraph(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "faq.docx")
	other := mustEditorCatSourceFile(t, scope, "terms.docx")
	source := "\x1eHLOXPH_6F30_0\x1fProof of payment:\x1eHLOXPH_6330_1\x1f A screenshot of the transfer."
	bold := `{"HLOXPH_6F30_0": "<b>", "HLOXPH_6330_1": "</b>"}`
	italic := `{"HLOXPH_6F30_0": "<i>", "HLOXPH_6330_1": "</i>"}`
	key := func(fileID, name, tags string) string {
		id := mustEditorCatKey(t, scope, fileID, name, source)
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set inline_tags=$1::jsonb where id=$2`, tags, id)
		require.NoError(t, err)
		return id
	}
	copies := []string{
		key(file, "word/document.xml#5", bold),
		key(file, "word/document.xml#13", bold),
		key(file, "word/document.xml#20", bold),
		key(file, "word/document.xml#26", bold),
	}
	italicCopy := key(file, "word/document.xml#40", italic)
	otherFile := key(other, "word/document.xml#5", bold)

	text := `\u001eHLOXPH_6F30_0\u001fJustificatif de paiement :\u001eHLOXPH_6330_1\u001f Une capture du virement.`
	translated := func(id string) bool {
		var count int
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1 and target_locale='fr' and text like '%Justificatif%'`, id).Scan(&count))
		return count == 1
	}
	save := func(id, group string) {
		t.Helper()
		body := `{"sourcePath":"faq.docx","targetLocale":"fr","externalStringId":"` + id + `","text":"` + text + `"` + group + `}`
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	}

	queue := readGroupedCatQueue(t, api, scope, "sourcePath=faq.docx")
	require.Len(t, queue.Segments, 2, "the four bold copies merge; the italic copy stays apart")

	editorCatGiveTask(t, scope, "fr")
	save(copies[1], "")
	for i, id := range copies {
		require.Equal(t, i == 1, translated(id), "an individual save writes only the copy edited")
	}

	save(copies[0], `,"group":{"sourcePath":"faq.docx"}`)
	for _, id := range copies {
		require.True(t, translated(id), "a merged save reaches every copy")
	}
	require.False(t, translated(italicCopy), "differently formatted copies are other strings")
	require.False(t, translated(otherFile), "copies in another file are outside the scope")
}

func TestParseEditorCatSourcePaths(t *testing.T) {
	require.Equal(t, []string{"a.json", "b.json"}, parseEditorCatSourcePaths(" a.json , b.json , a.json "))
	require.Equal(t, []string{"locales/fr.json"}, parseEditorCatSourcePaths("locales/fr.json"))
	require.Empty(t, parseEditorCatSourcePaths(""))
	require.Empty(t, parseEditorCatSourcePaths("  ,   , "))
}

func TestIntersectEditorCatIDs(t *testing.T) {
	selected := []string{
		"11111111-1111-1111-1111-111111111111",
		"22222222-2222-2222-2222-222222222222",
		"33333333-3333-3333-3333-333333333333",
		"11111111-1111-1111-1111-111111111111",
	}
	current := []string{
		"11111111-1111-1111-1111-111111111111",
		" 22222222-2222-2222-2222-222222222222 ",
	}
	require.Equal(t, []string{
		"11111111-1111-1111-1111-111111111111",
		"22222222-2222-2222-2222-222222222222",
	}, intersectEditorCatIDs(selected, current))
	require.Empty(t, intersectEditorCatIDs(selected, nil))
	require.Equal(t, []string{"binary:hero.png"}, intersectEditorCatIDs(
		[]string{"binary:hero.png", "binary:other.png"},
		[]string{"binary:hero.png"},
	))
}

func readGroupedCatQueue(t *testing.T, api *editorCatAPI, scope *testenv.Scope, query string) editorCatQueueFile {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?targetLocale=fr&grouped=true&"+query), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.ContentEditorQueue
}

func TestEditorCatGroupedQueueCollapsesIdenticalSources(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileA := mustEditorCatSourceFile(t, scope, "a.json")
	fileB := mustEditorCatSourceFile(t, scope, "b.json")
	first := mustEditorCatKey(t, scope, fileA, "member.a", "Member")
	mustEditorCatKey(t, scope, fileA, "member.b", "Member")
	mustEditorCatKey(t, scope, fileB, "member.c", "Member")
	mustEditorCatKey(t, scope, fileA, "member.lower", "member")
	mustEditorCatKey(t, scope, fileA, "image.one", "https://example.com/image.png")
	mustEditorCatKey(t, scope, fileA, "image.two", "https://example.com/image.png")

	queue := readGroupedCatQueue(t, api, scope, "sourcePath=*")
	require.Equal(t, 4, queue.Pagination.TotalCount)
	require.Len(t, queue.Segments, 4)
	counts := map[string]int{}
	for _, segment := range queue.Segments {
		require.NotNil(t, segment.OccurrenceCount)
		counts[segment.Key] = *segment.OccurrenceCount
	}
	require.Equal(t, map[string]int{"image.one": 1, "image.two": 1, "member.a": 3, "member.lower": 1}, counts)

	queue = readGroupedCatQueue(t, api, scope, "sourcePath=*&limit=1")
	require.Equal(t, 4, queue.Pagination.TotalCount)
	require.True(t, queue.Pagination.HasMore)

	queue = readGroupedCatQueue(t, api, scope, "sourcePath=*&sourcePaths=b.json")
	require.Len(t, queue.Segments, 1)
	require.Equal(t, 1, *queue.Segments[0].OccurrenceCount)

	queue = readGroupedCatQueue(t, api, scope, "sourcePath=a.json&search=member.b")
	require.Len(t, queue.Segments, 1)
	require.Equal(t, "member.b", queue.Segments[0].Key)
	require.Equal(t, 2, *queue.Segments[0].OccurrenceCount, "occurrences count the whole file scope, not only search matches")

	mustEditorCatTranslation(t, scope, first, "fr", "Membre", "approved")
	queue = readGroupedCatQueue(t, api, scope, "sourcePath=*")
	for _, segment := range queue.Segments {
		if segment.Key == "member.a" {
			require.Equal(t, "pending", *segment.GroupStatus, "one approved copy does not make the group complete")
			require.Equal(t, []string{"fr"}, segment.DivergentLocales)
		}
		if segment.Key == "member.lower" {
			require.Nil(t, segment.GroupStatus)
		}
	}

	queue = readGroupedCatQueue(t, api, scope, "sourcePath=*&queueFilter=untranslated")
	for _, segment := range queue.Segments {
		if segment.SourceText == "Member" {
			require.NotEqual(t, first, segment.ExternalStringID)
			require.Equal(t, 3, *segment.OccurrenceCount)
		}
	}

	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?targetLocale=fr&sourcePath=*"), "")
	require.Equal(t, http.StatusOK, rec.Code)
	require.NotContains(t, rec.Body.String(), "occurrenceCount")
	var individual struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &individual))
	repetitions := map[string]int{}
	for _, segment := range individual.ContentEditorQueue.Segments {
		if segment.RepetitionCount != nil {
			repetitions[segment.Key] = *segment.RepetitionCount
		}
	}
	require.Equal(t, map[string]int{"member.a": 3, "member.b": 3, "member.c": 3}, repetitions,
		"individual rows mark repetitions; media and unique strings stay unmarked")

	// Counted in the queue's file scope, whatever the search shows.
	rec = editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?targetLocale=fr&sourcePath=a.json&search=member.b"), "")
	require.Equal(t, http.StatusOK, rec.Code)
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &individual))
	require.Len(t, individual.ContentEditorQueue.Segments, 1)
	require.Equal(t, 2, *individual.ContentEditorQueue.Segments[0].RepetitionCount)
}

func TestEditorCatGroupedSaveUpdatesEveryOccurrenceInScope(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileA := mustEditorCatSourceFile(t, scope, "a.json")
	fileB := mustEditorCatSourceFile(t, scope, "b.json")
	fileC := mustEditorCatSourceFile(t, scope, "c.json")
	first := mustEditorCatKey(t, scope, fileA, "member.a", "Member")
	second := mustEditorCatKey(t, scope, fileB, "member.b", "Member")
	locked := mustEditorCatKey(t, scope, fileB, "member.locked", "Member")
	outside := mustEditorCatKey(t, scope, fileC, "member.c", "Member")
	other := mustEditorCatKey(t, scope, fileA, "other", "Members")
	_, err := scope.Pool.Exec(t.Context(), `insert into project_cat_segment_locks(organization_id,project_id,target_locale,external_string_id,locked_by_user_id) values($1,$2,'fr',$3,$4)`, scope.OrganizationID, scope.ProjectID, locked, scope.UserID)
	require.NoError(t, err)

	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + first + `","text":"Membre","group":{"sourcePath":"*","sourcePaths":["a.json","b.json"]}}`
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var response struct {
		Translation  editorCatTranslation `json:"translation"`
		UpdatedCount int                  `json:"updatedCount"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &response))
	require.Equal(t, "Membre", response.Translation.Text)

	translated := func(id string) bool {
		var count int
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1 and target_locale='fr' and text='Membre'`, id).Scan(&count))
		return count == 1
	}
	updated := make([]string, 0, 5)
	for _, item := range []struct{ name, id string }{
		{"first", first},
		{"second", second},
		{"locked", locked},
		{"outside", outside},
		{"other", other},
	} {
		if translated(item.id) {
			updated = append(updated, item.name)
		}
	}
	require.Equal(t, []string{"first", "second"}, updated)
	require.Equal(t, 2, response.UpdatedCount)

	var operations int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(distinct payload->>'operationId') from organization_activity_events where payload->>'projectId'=$1 and event_type='string_segment_translation_updated'`, scope.ProjectID).Scan(&operations))
	require.Equal(t, 1, operations)
	var counted, listed int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) filter (where payload->>'operationMemberCount'='2'), count(*) filter (where payload ? 'operationMemberIds') from organization_activity_events where payload->>'projectId'=$1 and event_type='string_segment_translation_updated'`, scope.ProjectID).Scan(&counted, &listed))
	require.Equal(t, 2, counted)
	require.Zero(t, listed)
}

func TestEditorCatQueueLeavesOutStringsTheFileNoLongerHas(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "workbook.xlsx")
	kept := mustEditorCatKey(t, scope, file, "A1", "Member")
	mustEditorCatKey(t, scope, file, "A2", "Member")
	dropped := mustEditorCatKey(t, scope, file, "B1", "Member")
	handHidden := mustEditorCatKey(t, scope, file, "C1", "Guest")
	// B1 was a string under earlier import settings; the re-read with the new ones hid it.
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true, hidden_by_sync_at=now() where id=$1`, dropped)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true where id=$1`, handHidden)
	require.NoError(t, err)

	queue := readGroupedCatQueue(t, api, scope, "sourcePath=workbook.xlsx")
	require.Equal(t, 2, queue.Pagination.TotalCount)
	counts := map[string]int{}
	for _, segment := range queue.Segments {
		counts[segment.Key] = *segment.OccurrenceCount
	}
	require.Equal(t, map[string]int{"A1": 2, "C1": 1}, counts,
		"a string hidden by sync is not listed or counted as a copy; one hidden by hand still is")

	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?targetLocale=fr&sourcePath=workbook.xlsx"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var individual struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &individual))
	require.Equal(t, 3, individual.ContentEditorQueue.Pagination.TotalCount, "the string count leaves it out too")

	queue = readGroupedCatQueue(t, api, scope, "sourcePath=workbook.xlsx&queueFilter=hidden")
	keys := []string{}
	for _, segment := range queue.Segments {
		keys = append(keys, segment.Key)
	}
	require.ElementsMatch(t, []string{"B1", "C1"}, keys, "the Hidden filter still shows it")

	body := `{"sourcePath":"workbook.xlsx","targetLocale":"fr","externalStringId":"` + kept + `","text":"Membre","group":{"sourcePath":"workbook.xlsx"}}`
	editorCatGiveTask(t, scope, "fr")
	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var response struct {
		UpdatedCount int `json:"updatedCount"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &response))
	require.Equal(t, 2, response.UpdatedCount)
	var droppedTranslations int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1`, dropped).Scan(&droppedTranslations))
	require.Zero(t, droppedTranslations, "a grouped save does not write the hidden copy")
}

func TestEditorCatGroupVariantsListDivergentTranslationsAndSaveOneVariant(t *testing.T) {
	api, scope := editorCatTestAPI(t, "reviewer")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	first := mustEditorCatKey(t, scope, file, "member.a", "Member")
	second := mustEditorCatKey(t, scope, file, "member.b", "Member")
	third := mustEditorCatKey(t, scope, file, "member.c", "Member")
	other := mustEditorCatKey(t, scope, file, "other", "Members")
	mustEditorCatTranslation(t, scope, first, "fr", "Membre", "approved")
	mustEditorCatTranslation(t, scope, second, "fr", "Adhérent", "draft")
	mustEditorCatTranslation(t, scope, other, "fr", "Autres", "draft")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set max_length=12 where id=$1`, first)
	require.NoError(t, err)

	readVariants := func() []editorCatGroupVariant {
		path := editorCatPathFor(scope, "/files/detail/cat/segments/"+first+"/variants?targetLocale=fr&sourcePath=a.json&groupSourcePath=a.json")
		rec := editorCatRequestScope(api, scope, http.MethodGet, path, "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Variants []editorCatGroupVariant `json:"variants"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body.Variants
	}
	variants := readVariants()
	require.Len(t, variants, 3)
	require.Equal(t, "Membre", variants[0].Text)
	require.True(t, variants[0].IsApproved)
	require.NotNil(t, variants[0].Occurrences[0].MaxLength)
	require.Equal(t, 12, *variants[0].Occurrences[0].MaxLength)
	require.Equal(t, "Adhérent", variants[1].Text)
	require.False(t, variants[1].IsApproved)
	require.Equal(t, "", variants[2].Text)
	require.Equal(t, third, variants[2].Occurrences[0].ID)
	for _, variant := range variants {
		for _, occurrence := range variant.Occurrences {
			require.NotEqual(t, other, occurrence.ID, "variants stay inside the identical-source group")
		}
	}

	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + third + `","text":"Adhérent","group":{"sourcePath":"a.json","occurrenceIds":["` + third + `"]}}`
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	variants = readVariants()
	require.Len(t, variants, 2)
	require.Equal(t, "Membre", variants[0].Text, "the other variant is untouched")
	require.Len(t, variants[1].Occurrences, 2)

	queue := readGroupedCatQueue(t, api, scope, "sourcePath=a.json")
	var grouped *editorCatSegment
	for i := range queue.Segments {
		if queue.Segments[i].SourceText == "Member" {
			grouped = &queue.Segments[i]
		}
	}
	require.NotNil(t, grouped)
	require.Equal(t, "needs_review", *grouped.GroupStatus)
	require.Equal(t, []string{"fr"}, grouped.DivergentLocales)

	body = `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + first + `","text":"Membre","approve":true,"group":{"sourcePath":"a.json"}}`
	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	queue = readGroupedCatQueue(t, api, scope, "sourcePath=a.json")
	grouped = nil
	for i := range queue.Segments {
		if queue.Segments[i].SourceText == "Member" {
			grouped = &queue.Segments[i]
		}
	}
	require.NotNil(t, grouped)
	require.Equal(t, "reviewed", *grouped.GroupStatus)
	require.Empty(t, grouped.DivergentLocales)
}

func TestEditorCatGroupedSaveHonorsFileMessageFormat(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	icuArg := mustEditorCatKey(t, scope, file, "icu.arg", "Hello {name}")
	interpolation := mustEditorCatKey(t, scope, file, "i18n.arg", "Hello {{name}}")
	_, err := scope.Pool.Exec(t.Context(), `update repository_source_files set message_format='i18next' where id=$1`, file)
	require.NoError(t, err)

	allowed := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + icuArg + `","text":"Bonjour","group":{"sourcePath":"a.json","occurrenceIds":["` + icuArg + `"]}}`
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), allowed)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	rejected := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + interpolation + `","text":"Bonjour","group":{"sourcePath":"a.json","occurrenceIds":["` + interpolation + `"]}}`
	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), rejected)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "group_member_validation_failed")

	var saved int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1`, interpolation).Scan(&saved))
	require.Zero(t, saved)
}

func TestEditorCatGroupedSaveHonorsFilePlaceholderPatterns(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, file, "token.arg", "Hello [[name]]")
	_, err := scope.Pool.Exec(t.Context(), `update repository_source_files set placeholder_patterns=$2::jsonb where id=$1`, file, `["\\[\\[\\w+\\]\\]"]`)
	require.NoError(t, err)

	queue := readGroupedCatQueue(t, api, scope, "sourcePath=a.json")
	require.Equal(t, []string{`\[\[\w+\]\]`}, queue.PlaceholderPatterns)

	rejected := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + keyID + `","text":"Bonjour","group":{"sourcePath":"a.json","occurrenceIds":["` + keyID + `"]}}`
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), rejected)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "group_member_validation_failed")
	require.Contains(t, rec.Body.String(), "[[name]]")

	var saved int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1`, keyID).Scan(&saved))
	require.Zero(t, saved)

	allowed := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + keyID + `","text":"Bonjour [[name]]","group":{"sourcePath":"a.json","occurrenceIds":["` + keyID + `"]}}`
	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), allowed)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1 and text='Bonjour [[name]]'`, keyID).Scan(&saved))
	require.Equal(t, 1, saved)
}

func TestEditorCatUsesProjectPlaceholderPatternsUntilFileSetsItsOwn(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, file, "token.arg", "Hello [[name]]")
	_, err := scope.Pool.Exec(t.Context(), `update projects set placeholder_patterns=$2::jsonb where id=$1`, scope.ProjectID, `["\\[\\[\\w+\\]\\]"]`)
	require.NoError(t, err)

	queue := readGroupedCatQueue(t, api, scope, "sourcePath=a.json")
	require.Equal(t, []string{`\[\[\w+\]\]`}, queue.PlaceholderPatterns)

	dropped := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + keyID + `","text":"Bonjour","group":{"sourcePath":"a.json","occurrenceIds":["` + keyID + `"]}}`
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), dropped)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "[[name]]")

	// An empty list of the file's own turns the project's patterns off for that file.
	_, err = scope.Pool.Exec(t.Context(), `update repository_source_files set placeholder_patterns='[]'::jsonb where id=$1`, file)
	require.NoError(t, err)
	queue = readGroupedCatQueue(t, api, scope, "sourcePath=a.json")
	require.Empty(t, queue.PlaceholderPatterns)
	rec = editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), dropped)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

func TestEditorCatGroupedSaveValidatesEachOccurrenceMaxLength(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	first := mustEditorCatKey(t, scope, file, "member.a", "Member")
	second := mustEditorCatKey(t, scope, file, "member.b", "Member")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set max_length=20 where id=$1`, first)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update project_translation_keys set max_length=5 where id=$1`, second)
	require.NoError(t, err)

	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + first + `","text":"123456","group":{"sourcePath":"a.json"}}`
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())

	var count int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1`, second).Scan(&count))
	require.Zero(t, count)
}

func TestEditorCatGroupedQueueReportsStrictestLimitOfOtherCopies(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	row := mustEditorCatKey(t, scope, file, "member.a", "Member")
	strict := mustEditorCatKey(t, scope, file, "member.b", "Member")
	locked := mustEditorCatKey(t, scope, file, "member.c", "Member")
	dropped := mustEditorCatKey(t, scope, file, "member.d", "Member")
	mustEditorCatKey(t, scope, file, "member.e", "Member")
	single := mustEditorCatKey(t, scope, file, "single", "Guest")
	for id, limit := range map[string]int{row: 14, strict: 8, locked: 3, dropped: 2, single: 5} {
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set max_length=$2 where id=$1`, id, limit)
		require.NoError(t, err)
	}
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set is_hidden=true, hidden_by_sync_at=now() where id=$1`, dropped)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `insert into project_cat_segment_locks(organization_id,project_id,target_locale,external_string_id) values($1,$2,'fr',$3)`,
		scope.OrganizationID, scope.ProjectID, locked)
	require.NoError(t, err)

	segments := map[string]editorCatSegment{}
	for _, segment := range readGroupedCatQueue(t, api, scope, "sourcePath=a.json").Segments {
		segments[segment.SourceText] = segment
	}
	require.Len(t, segments, 2)
	merged := segments["Member"]
	require.Equal(t, row, merged.ExternalStringID)
	require.NotNil(t, merged.MaxLength)
	require.Equal(t, 14, *merged.MaxLength, "the row keeps its own limit")
	require.NotNil(t, merged.OtherCopiesMaxLength)
	require.Equal(t, 8, *merged.OtherCopiesMaxLength, "locked and dropped copies do not count")
	require.Nil(t, segments["Guest"].OtherCopiesMaxLength)
}

func TestEditorCatGroupedQueueLimitLeavesOutCopiesOutsideTranslatorsTask(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	first := mustEditorCatKey(t, scope, file, "member.a", "Member")
	second := mustEditorCatKey(t, scope, file, "member.b", "Member")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set max_length=8 where id=$1`, second)
	require.NoError(t, err)

	limit := func() *int {
		t.Helper()
		queue := readGroupedCatQueue(t, api, scope, "sourcePath=a.json")
		require.Len(t, queue.Segments, 1)
		require.Equal(t, first, queue.Segments[0].ExternalStringID)
		return queue.Segments[0].OtherCopiesMaxLength
	}
	require.Nil(t, limit(), "a save would not write the other copy")

	editorCatGiveTask(t, scope, "fr")
	require.NotNil(t, limit())
	require.Equal(t, 8, *limit())
}

func TestEditorCatGroupedSaveAnywayPassesLengthAndRecordsOverridePerCopy(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	first := mustEditorCatKey(t, scope, file, "member.a", "Member")
	second := mustEditorCatKey(t, scope, file, "member.b", "Member")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set max_length=14 where id=$1`, first)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update project_translation_keys set max_length=8 where id=$1`, second)
	require.NoError(t, err)
	path := editorCatPathFor(scope, "/files/detail/cat/translations")

	// Without Save anyway the strictest copy still blocks the whole group.
	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + first + `","text":"Adhérent123","group":{"sourcePath":"a.json"}}`
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, path, body)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "group_member_validation_failed")

	// The character limit is must fix by default, so Save anyway does not pass it either.
	body = `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + first + `","text":"Adhérent123","group":{"sourcePath":"a.json"},"qa":{"overridden":true,"failed":[]}}`
	rec = editorCatRequestScope(api, scope, http.MethodPost, path, body)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "qa_must_fix_failed")

	// Once the project lets translators dismiss it, Save anyway passes the limit.
	_, err = scope.Pool.Exec(t.Context(), `update projects set qa_check_policy = jsonb_set(qa_check_policy, '{length,dismissible}', 'true'::jsonb) where id=$1`, scope.ProjectID)
	require.NoError(t, err)
	rec = editorCatRequestScope(api, scope, http.MethodPost, path, body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	latest := func(keyID string) revisionQaCheck {
		t.Helper()
		var raw []byte
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
			select r.qa_check from project_translation_revisions r
			where r.translation_key_id=$1 and r.target_locale='fr'
			order by r.created_at desc, r.id desc limit 1`, keyID).Scan(&raw))
		var record revisionQaCheck
		require.NoError(t, json.Unmarshal(raw, &record))
		return record
	}
	for _, keyID := range []string{first, second} {
		var count int
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1 and target_locale='fr' and text='Adhérent123'`, keyID).Scan(&count))
		require.Equal(t, 1, count)
	}
	// The 14-character copy fits, so it has nothing to override; the 8-character copy records it.
	fits := latest(first)
	require.False(t, fits.Overridden)
	require.NotContains(t, fits.Failed, revisionQaFailure{ID: "length", Status: "fail", Category: "length"})
	overrun := latest(second)
	require.True(t, overrun.Overridden)
	require.Contains(t, overrun.Failed, revisionQaFailure{ID: "length", Status: "fail", Category: "length"})
}

func TestEditorCatGroupedSaveAnywayStillBlocksPlaceholderMismatch(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	first := mustEditorCatKey(t, scope, file, "greeting.a", "Hello {name}")
	second := mustEditorCatKey(t, scope, file, "greeting.b", "Hello {name}")

	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + first + `","text":"Bonjour","group":{"sourcePath":"a.json"},"qa":{"overridden":true,"failed":[]}}`
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "group_member_validation_failed")

	for _, keyID := range []string{first, second} {
		var count int
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1`, keyID).Scan(&count))
		require.Zero(t, count)
	}
}

func TestEditorCatGroupVariantsListEachCopysContextNote(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	header := mustEditorCatKey(t, scope, file, "header.cta", "Start")
	footer := mustEditorCatKey(t, scope, file, "footer.cta", "Start")
	blank := mustEditorCatKey(t, scope, file, "modal.cta", "Start")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set context='Header button', max_length=8 where id=$1`, header)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update project_translation_keys set context='Footer link' where id=$1`, footer)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update project_translation_keys set context='  ' where id=$1`, blank)
	require.NoError(t, err)

	path := editorCatPathFor(scope, "/files/detail/cat/segments/"+header+"/variants?targetLocale=fr&sourcePath=a.json&groupSourcePath=a.json")
	rec := editorCatRequestScope(api, scope, http.MethodGet, path, "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Variants []editorCatGroupVariant `json:"variants"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Len(t, body.Variants, 1)

	byID := map[string]editorCatGroupOccurrence{}
	for _, occurrence := range body.Variants[0].Occurrences {
		byID[occurrence.ID] = occurrence
	}
	require.Len(t, byID, 3)
	require.NotNil(t, byID[header].Context)
	require.Equal(t, "Header button", *byID[header].Context)
	require.NotNil(t, byID[header].MaxLength)
	require.Equal(t, 8, *byID[header].MaxLength)
	require.NotNil(t, byID[footer].Context)
	require.Equal(t, "Footer link", *byID[footer].Context)
	require.Nil(t, byID[footer].MaxLength)
	require.Nil(t, byID[blank].Context, "a blank note is omitted")
}

func TestEditorCatGroupVariantsRejectsForeignSegment(t *testing.T) {
	foreign := testenv.Seed(t, testenv.Options{Role: "translator", WithProject: true})
	foreignFile := mustEditorCatSourceFile(t, foreign, "a.json")
	foreignKey := mustEditorCatKey(t, foreign, foreignFile, "member.foreign", "Member")

	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	mustEditorCatKey(t, scope, file, "member.local", "Member")

	path := editorCatPathFor(scope, "/files/detail/cat/segments/"+foreignKey+"/variants?targetLocale=fr&sourcePath=a.json&groupSourcePath=a.json")
	rec := editorCatRequestScope(api, scope, http.MethodGet, path, "")
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
}

func TestEditorCatGroupedQueuePrefersUnlockedRepresentative(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	locked := mustEditorCatKey(t, scope, file, "member.a", "Member")
	unlocked := mustEditorCatKey(t, scope, file, "member.b", "Member")
	_, err := scope.Pool.Exec(t.Context(), `insert into project_cat_segment_locks(organization_id,project_id,target_locale,external_string_id,locked_by_user_id) values($1,$2,'fr',$3,$4)`, scope.OrganizationID, scope.ProjectID, locked, scope.UserID)
	require.NoError(t, err)

	queue := readGroupedCatQueue(t, api, scope, "sourcePath=a.json")
	require.Len(t, queue.Segments, 1)
	require.Equal(t, unlocked, queue.Segments[0].ExternalStringID)
	require.Nil(t, queue.Segments[0].IsLocked)
	require.Equal(t, 2, *queue.Segments[0].OccurrenceCount)
}

func TestEditorCatGroupedSaveSkipsLockedRepresentative(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	first := mustEditorCatKey(t, scope, file, "member.a", "Member")
	second := mustEditorCatKey(t, scope, file, "member.b", "Member")
	_, err := scope.Pool.Exec(t.Context(), `insert into project_cat_segment_locks(organization_id,project_id,target_locale,external_string_id,locked_by_user_id) values($1,$2,'fr',$3,$4)`, scope.OrganizationID, scope.ProjectID, first, scope.UserID)
	require.NoError(t, err)

	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + first + `","text":"Membre","group":{"sourcePath":"a.json"}}`
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var count int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1 and text='Membre'`, first).Scan(&count))
	require.Zero(t, count)
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1 and text='Membre'`, second).Scan(&count))
	require.Equal(t, 1, count)
}

func TestEditorCatGroupedSaveRejectsWhenEveryOccurrenceLocked(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	first := mustEditorCatKey(t, scope, file, "member.a", "Member")
	second := mustEditorCatKey(t, scope, file, "member.b", "Member")
	_, err := scope.Pool.Exec(t.Context(), `insert into project_cat_segment_locks(organization_id,project_id,target_locale,external_string_id,locked_by_user_id) values($1,$2,'fr',$3,$4),($1,$2,'fr',$5,$4)`, scope.OrganizationID, scope.ProjectID, first, scope.UserID, second)
	require.NoError(t, err)

	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + first + `","text":"Membre","group":{"sourcePath":"a.json"}}`
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body)
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
}

func TestEditorCatUngroupedSaveRefusesTextOverTheCharacterLimit(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, file, "member.a", "Member")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set max_length=5 where id=$1`, keyID)
	require.NoError(t, err)

	// The project's stored policy (the column default) has length with no dismissible: it is
	// must fix, so the save is refused even when the editor reports Save anyway.
	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + keyID + `","text":"123456","qa":{"overridden":true,"failed":[]}}`
	editorCatGiveTask(t, scope, "fr")
	path := editorCatPathFor(scope, "/files/detail/cat/translations")
	rec := editorCatRequestScope(api, scope, http.MethodPost, path, body)
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "qa_must_fix_failed")
	count := func() int {
		t.Helper()
		var n int
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1 and text='123456'`, keyID).Scan(&n))
		return n
	}
	require.Zero(t, count())

	// A project that lets translators dismiss it keeps the limit advisory.
	_, err = scope.Pool.Exec(t.Context(), `update projects set qa_check_policy = jsonb_set(qa_check_policy, '{length,dismissible}', 'true'::jsonb) where id=$1`, scope.ProjectID)
	require.NoError(t, err)
	rec = editorCatRequestScope(api, scope, http.MethodPost, path, body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, 1, count())
}

func TestEditorCatGroupedSaveStaysOnTheRepresentativeBranch(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	mainFile := mustEditorCatSourceFile(t, scope, "a.json")
	mainFirst := mustEditorCatKey(t, scope, mainFile, "member.a", "Member")
	mainSecond := mustEditorCatKey(t, scope, mainFile, "member.b", "Member")
	mustEditorCatTranslation(t, scope, mainFirst, "fr", "Membre", "approved")
	mustEditorCatTranslation(t, scope, mainSecond, "fr", "Membre", "approved")

	featureFile := mustEditorCatSourceFileOnBranch(t, scope, "a.json", "feature-checkout")
	featureFirst := mustEditorCatBranchKey(t, scope, featureFile, "feature-checkout", "member.a", "Member")
	featureSecond := mustEditorCatBranchKey(t, scope, featureFile, "feature-checkout", "member.b", "Member")

	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + featureFirst + `","text":"Adhérent","group":{"sourcePath":"a.json"}}`
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	translated := func(id string) string {
		var text string
		err := scope.Pool.QueryRow(t.Context(), `select coalesce((select text from project_translations where translation_key_id=$1 and target_locale='fr'), '')`, id).Scan(&text)
		require.NoError(t, err)
		return text
	}
	require.Equal(t, "Adhérent", translated(featureFirst))
	require.Equal(t, "Adhérent", translated(featureSecond))
	require.Equal(t, "Membre", translated(mainFirst), "grouped save must not write the parent branch")
	require.Equal(t, "Membre", translated(mainSecond), "grouped save must not write the parent branch")

	path := editorCatPathFor(scope, "/files/detail/cat/segments/"+featureFirst+"/variants?targetLocale=fr&sourcePath=a.json&groupSourcePath=a.json")
	rec = editorCatRequestScope(api, scope, http.MethodGet, path, "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var variants struct {
		Variants []editorCatGroupVariant `json:"variants"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &variants))
	require.Len(t, variants.Variants, 1)
	require.Equal(t, "Adhérent", variants.Variants[0].Text)
	ids := make([]string, 0, 2)
	for _, occurrence := range variants.Variants[0].Occurrences {
		ids = append(ids, occurrence.ID)
	}
	require.ElementsMatch(t, []string{featureFirst, featureSecond}, ids)
}

func TestEditorCatSaveFindsVersionBranchKeysWithoutBranchQuery(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	mustEditorCatSourceFile(t, scope, "a.json")
	featureFile := mustEditorCatSourceFileOnBranch(t, scope, "a.json", "feature-checkout")
	featureKey := mustEditorCatBranchKey(t, scope, featureFile, "feature-checkout", "hello", "Hello")

	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + featureKey + `","text":"Bonjour"}`
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var count int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1 and text='Bonjour'`, featureKey).Scan(&count))
	require.Equal(t, 1, count)
}

func TestEditorCatHideUpdatesVersionBranchKeysWithoutBranchQuery(t *testing.T) {
	api, scope := editorCatTestAPI(t, "localization_manager")
	mustEditorCatSourceFile(t, scope, "a.json")
	featureFile := mustEditorCatSourceFileOnBranch(t, scope, "a.json", "feature-checkout")
	featureKey := mustEditorCatBranchKey(t, scope, featureFile, "feature-checkout", "hello", "Hello")

	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/strings/hidden"), `{"sourcePath":"a.json","externalStringIds":["`+featureKey+`"],"isHidden":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var hidden bool
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select is_hidden from project_translation_keys where id=$1`, featureKey).Scan(&hidden))
	require.True(t, hidden)
}

func TestEditorCatGroupedSaveDropsKeysThatLeftTheGroup(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	first := mustEditorCatKey(t, scope, file, "member.a", "Member")
	second := mustEditorCatKey(t, scope, file, "member.b", "Member")
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set source_text='Members' where id=$1`, second)
	require.NoError(t, err)

	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + first + `","text":"Membre","group":{"sourcePath":"a.json"}}`
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var count int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1 and text='Membre'`, first).Scan(&count))
	require.Equal(t, 1, count)
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from project_translations where translation_key_id=$1`, second).Scan(&count))
	require.Zero(t, count)
}

func TestEditorCatGroupedSaveSkipsApprovedOccurrencesForTranslators(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	file := mustEditorCatSourceFile(t, scope, "a.json")
	first := mustEditorCatKey(t, scope, file, "member.a", "Member")
	approved := mustEditorCatKey(t, scope, file, "member.b", "Member")
	mustEditorCatTranslation(t, scope, approved, "fr", "Adhérent", "approved")

	body := `{"sourcePath":"a.json","targetLocale":"fr","externalStringId":"` + first + `","text":"Membre","group":{"sourcePath":"a.json"}}`
	editorCatGiveTask(t, scope, "fr")
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"), body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	var text, status string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select text, status::text from project_translations where translation_key_id=$1 and target_locale='fr'`, approved).Scan(&text, &status))
	require.Equal(t, "Adhérent", text)
	require.Equal(t, "approved", status)
}

// Another expression in the index, or here, would make every page of the editor read the whole
// project again, and no other test would fail.
func TestEditorCatGroupIdentityIsIndexed(t *testing.T) {
	_, scope := editorCatTestAPI(t, "admin")
	// Enough strings that the index is cheaper than any other on the project.
	seedLargeProject(t, scope, stringsPerFile)
	tx, err := scope.Pool.Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(t.Context()) }()
	_, err = tx.Exec(t.Context(), `select set_config('enable_seqscan', 'off', true)`)
	require.NoError(t, err)
	rows, err := tx.Query(t.Context(), `
		explain select k.id from project_translation_keys k
		where k.project_id = $1 and md5(`+editorCatGroupIdentitySQL("k")+`) = any(array['a', 'b'])`, scope.ProjectID)
	require.NoError(t, err)
	plan, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	require.Regexp(t, `idx_project_translation_keys_identity[\s\S]*Index Cond: .*md5\(`, strings.Join(plan, "\n"))
}
