package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// mustHowRevision writes a translation's text with its origin and keeps it in the history.
func mustHowRevision(t *testing.T, scope *testenv.Scope, keyID, text, origin, jobID, actorKind string, at time.Time) {
	t.Helper()
	provenance := "agent"
	if actorKind == "user" {
		provenance = "manual"
	}
	_, err := scope.Pool.Exec(t.Context(), `
        with saved as (
            insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, origin, provenance, source_job_id)
            values ($1, $2, $3, 'fr', $4, 'needs_review', $5, $6::project_translation_provenance, nullif($7, ''))
            on conflict (translation_key_id, target_locale) do update set text = excluded.text, origin = excluded.origin
            returning id
        )
        insert into project_translation_revisions (
            organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
            origin, provenance, source_job_id, actor_kind, actor_user_id, created_at
        ) select $1, $2, id, $3, 'fr', $4, 'needs_review', $5, $6::project_translation_provenance, nullif($7, ''), $8,
            case when $8 = 'user' then $9::uuid end, $10 from saved`,
		scope.OrganizationID, scope.ProjectID, keyID, text, origin, provenance, jobID, actorKind, scope.UserID, at)
	require.NoError(t, err)
}

func mustHowExec(t *testing.T, scope *testenv.Scope, sql string, args ...any) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), sql, args...)
	require.NoError(t, err)
}

func mustHowKeyInput(t *testing.T, scope *testenv.Scope, jobID, keyID, input string) {
	t.Helper()
	mustHowExec(t, scope, `insert into translation_job_key_inputs (job_id, translation_key_id, target_locale, input) values ($1, $2, 'fr', $3::jsonb)`,
		jobID, keyID, input)
}

func editorCatHow(t *testing.T, api *editorCatAPI, scope *testenv.Scope, sourcePath, keyID string) *editorCatHowTranslated {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope,
		"/files/detail/cat/segments/"+keyID+"/how-translated?targetLocale=fr&sourcePath="+url.QueryEscape(sourcePath)), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		HowTranslated *editorCatHowTranslated `json:"howTranslated"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.HowTranslated
}

const howKeyInput = `{
	"sourceText":"Open the dashboard","engine":"llm","model":{"provider":"openai","model":"gpt-5","credentialSource":"managed"},
	"glossaryTerms":[
		{"sourceTerm":"dashboard","targetTerm":"tableau de bord","targetLocale":"fr","forbidden":false,"caseSensitive":false},
		{"sourceTerm":"Open","targetTerm":"Ouvrir","targetLocale":"fr","forbidden":false,"caseSensitive":false},
		{"sourceTerm":"invoice","targetTerm":"facture","targetLocale":"fr","forbidden":false,"caseSensitive":false}
	],
	"matches":[{"source":"Open the board","target":"Ouvrir le tableau","score":82,"memoryName":"Product TM"}],
	"guidelines":[{"documentId":"d","revisionId":"r","version":3,"title":"Tone of voice","mandatory":true}],
	"projectContext":"An analytics app","stringContext":"Button","screenshot":true,"retried":true}`

func TestEditorCatHowTranslatedByAKeyJob(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "open", "Open the dashboard")
	job := mustProjectJob(t, scope, projectJobSeed{jobType: "keys"})
	madeAt := time.Now().Add(-time.Hour)
	mustHowRevision(t, scope, keyID, "Ouvrir le dashboard", "machine", job, "job", madeAt)
	mustHowKeyInput(t, scope, job, keyID, howKeyInput)
	mustHowExec(t, scope, `
        insert into translation_quality_estimates (organization_id, project_id, translation_id, translation_key_id, target_locale,
            score, reason, source_hash, target_hash, domain, estimator_version)
        select t.organization_id, t.project_id, t.id, k.id, 'fr', 12, 'Untranslated word', md5(k.source_text), md5(t.text), 'general', 1
        from project_translations t join project_translation_keys k on k.id = t.translation_key_id where k.id = $1`, keyID)

	how := editorCatHow(t, api, scope, "a.json", keyID)
	require.True(t, how.Saved)
	require.Equal(t, "machine", how.Origin)
	require.Equal(t, &editorCatHowModel{Provider: "openai", Model: "gpt-5"}, how.Model)
	// A term the string does not hold is left out.
	require.Equal(t, []editorCatHowTerm{
		{Source: "dashboard", Target: "tableau de bord"},
		{Source: "Open", Target: "Ouvrir", Followed: true},
	}, how.GlossaryTerms)
	percent := 82
	require.Equal(t, []editorCatHowMatch{{Source: "Open the board", Target: "Ouvrir le tableau", MatchPercent: &percent, MemoryName: "Product TM"}}, how.Matches)
	require.Equal(t, []editorCatHowGuideline{{Title: "Tone of voice", Version: 3, Mandatory: true}}, how.Guidelines)
	require.Equal(t, "An analytics app", how.ProjectContext)
	require.Equal(t, "Button", how.StringContext)
	require.True(t, how.Screenshot)
	require.True(t, how.AskedAgain)
	require.Equal(t, 12, how.Quality.Score)
	require.Equal(t, []string{editorCatCheckTerm, editorCatCheckQuality}, how.Checks)

	// A person's change keeps the AI's text and uses the term, and the source changes after.
	mustHowRevision(t, scope, keyID, "Ouvrir le tableau de bord", "machine_post_edited", "", "user", madeAt.Add(time.Minute))
	mustHowExec(t, scope, `update project_translation_keys set source_text = 'Open your dashboard' where id = $1`, keyID)
	how = editorCatHow(t, api, scope, "a.json", keyID)
	require.Equal(t, "Ouvrir le dashboard", *how.OriginalText)
	require.Equal(t, "Ada Lovelace", how.Edit.Name)
	require.Equal(t, formatActivityLogTime(madeAt.Truncate(time.Microsecond)), how.TranslatedAt)
	require.Equal(t, "Open the dashboard", *how.EarlierSourceText)
	require.Nil(t, how.Quality, "an estimate of another text says nothing about this one")
	require.Equal(t, []string{editorCatCheckSourceChanged}, how.Checks)
}

func TestEditorCatHowTranslatedByAFileJob(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	job := mustProjectJob(t, scope, projectJobSeed{jobType: "file"})
	mustHowExec(t, scope, `update jobs set generation_provenance = $2::jsonb where id = $1`, job, `{
		"model":{"provider":"openai","model":"gpt-5","credentialSource":"managed"},
		"languageModels":[{"provider":"anthropic","model":"claude","credentialSource":"managed","locales":["fr"]}],
		"guidelines":{"documents":[{"title":"French style","version":2,"mandatory":false,"locale":"fr"},{"title":"German style","version":1,"mandatory":false,"locale":"de"}]}}`)
	chunk := func(ordinal int, promptInput string) string {
		var id string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
            insert into file_translation_chunks (job_id, locale, status, ordinal, segment_count, prompt_input)
            values ($1, 'fr', 'done', $2, 1, $3::jsonb) returning id::text`, job, ordinal, promptInput).Scan(&id))
		return id
	}
	seed := func(key, text, origin, segmentOrigin, chunkID string, tmScore *int, examples *string) string {
		keyID := mustEditorCatKey(t, scope, fileID, key, "Save changes")
		mustHowRevision(t, scope, keyID, text, origin, job, "job", time.Now())
		mustHowExec(t, scope, `insert into file_translation_strings (job_id, key, ordinal, source_text) values ($1, $2, 0, 'Save changes')`, job, key)
		mustHowExec(t, scope, `insert into file_translation_segments (job_id, locale, key, status, origin, chunk_id, tm_score, examples)
            values ($1, 'fr', $2, 'accepted', $3, nullif($4, '')::uuid, $5, $6::jsonb)`, job, key, segmentOrigin, chunkID, tmScore, examples)
		return keyID
	}
	examples := `[{"source":"Save","target":"Enregistrer","score":71}]`
	withContext := chunk(0, `{"context":{"projectTranslationContext":"A photo app","jobContext":"Spring release","knowledgeMemory":"rules",
		"glossaryTerms":[{"sourceTerm":"changes","targetTerm":"modifications","targetLocale":"fr"}]}}`)
	full := seed("full", "Enregistrer les modifications", "machine", "model", withContext, nil, &examples)
	textOnly := seed("bare", "Enregistrer", "machine", "model", chunk(1, `{"context":{"projectName":"Shop"}}`), nil, nil)
	score := 97
	memory := seed("memory", "Enregistrer tout", "memory", "memory", "", &score, nil)

	how := editorCatHow(t, api, scope, "a.json", full)
	require.True(t, how.Saved)
	require.Equal(t, &editorCatHowModel{Provider: "anthropic", Model: "claude"}, how.Model)
	require.Equal(t, []editorCatHowTerm{{Source: "changes", Target: "modifications", Followed: true}}, how.GlossaryTerms)
	percent := 71
	require.Equal(t, []editorCatHowMatch{{Source: "Save", Target: "Enregistrer", MatchPercent: &percent}}, how.Matches)
	require.Equal(t, []editorCatHowGuideline{{Title: "French style", Version: 2}}, how.Guidelines)
	require.Equal(t, "A photo app", how.ProjectContext)
	require.Equal(t, "Spring release", how.JobDescription)
	require.Empty(t, how.Checks)

	how = editorCatHow(t, api, scope, "a.json", textOnly)
	require.True(t, how.Saved)
	require.Empty(t, how.Guidelines, "the job's guidelines were not in this chunk")
	require.Equal(t, []string{editorCatCheckTextOnly}, how.Checks)

	how = editorCatHow(t, api, scope, "a.json", memory)
	require.Equal(t, 97, *how.MemoryMatchPercent)
	require.Empty(t, how.Checks)
}

func TestEditorCatHowTranslatedForAPage(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	job := mustProjectJob(t, scope, projectJobSeed{jobType: "keys"})
	engine := mustEditorCatKey(t, scope, fileID, "engine", "Hello")
	mustHowRevision(t, scope, engine, "Bonjour", "machine", job, "job", time.Now())
	mustHowKeyInput(t, scope, job, engine, `{"sourceText":"Hello","engine":"machine_translation","model":{"provider":"lara","model":"lara","credentialSource":"managed"},"glossaryTerms":[],"matches":[],"guidelines":[]}`)
	bare := mustEditorCatKey(t, scope, fileID, "bare", "Bye")
	mustHowRevision(t, scope, bare, "Au revoir", "machine", job, "job", time.Now())
	mustHowKeyInput(t, scope, job, bare, `{"sourceText":"Bye","engine":"llm","model":{"provider":"openai","model":"gpt-5","credentialSource":"managed"},"glossaryTerms":[],"matches":[],"guidelines":[]}`)
	unknown := mustEditorCatKey(t, scope, fileID, "unknown", "Yes")
	mustHowRevision(t, scope, unknown, "Oui", "machine", "", "agent", time.Now())
	empty := mustEditorCatKey(t, scope, fileID, "empty", "No")
	other := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "b.json"), "other", "Maybe")
	mustHowRevision(t, scope, other, "Peut-être", "machine", "", "agent", time.Now())

	segment := func(id string) string { return `{"externalStringId":"` + id + `","sourcePath":"a.json"}` }
	ask := func(locales string) (int, []editorCatHowSummary) {
		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/how-translated"),
			`{"targetLocales":`+locales+`,"segments":[`+segment(engine)+`,`+segment(bare)+`,`+segment(unknown)+`,`+segment(empty)+`,`+segment(other)+`]}`)
		var body struct {
			Strings []editorCatHowSummary `json:"strings"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return rec.Code, body.Strings
	}
	code, strings := ask(`["fr"]`)
	require.Equal(t, http.StatusOK, code)
	// Nothing is said about a string without a translation, or one of another file. An engine is
	// always sent the text alone, so that is no sign to check, and neither is knowing nothing.
	require.Equal(t, []editorCatHowSummary{
		{ExternalStringID: engine, Origin: "machine", Checks: []string{}},
		{ExternalStringID: bare, Origin: "machine", Checks: []string{editorCatCheckTextOnly}},
		{ExternalStringID: unknown, Origin: "machine", Checks: []string{}},
	}, strings)
	code, _ = ask(`["fr","de"]`)
	require.Equal(t, http.StatusBadRequest, code)

	require.True(t, editorCatHow(t, api, scope, "a.json", engine).MachineTranslation)
	require.False(t, editorCatHow(t, api, scope, "a.json", unknown).Saved)
	require.Nil(t, editorCatHow(t, api, scope, "a.json", empty))
}

func TestVendorHowTranslated(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	f.mustTask(t, taskSeed{step: "edit"})
	job := mustProjectJob(t, f.scope, projectJobSeed{jobType: "keys"})
	mustHowRevision(t, f.scope, f.keyID, "Ouvrir le dashboard", "machine", job, "job", time.Now())
	mustHowKeyInput(t, f.scope, job, f.keyID, howKeyInput)

	how := editorCatHow(t, f.editor, f.scope, f.path, f.keyID)
	require.True(t, how.Saved)
	require.Len(t, how.GlossaryTerms, 2)
	require.Len(t, how.Matches, 1)
	require.Empty(t, how.Matches[0].MemoryName)
	require.Empty(t, how.Guidelines)
	require.Empty(t, how.ProjectContext)
	require.Empty(t, how.JobDescription)
	require.NotContains(t, how.Checks, editorCatCheckTextOnly)

	body := func(path, key, locale string) string {
		return `{"segments":[{"externalStringId":"` + key + `","sourcePath":"` + path + `"}],"targetLocales":["` + locale + `"]}`
	}
	require.Equal(t, http.StatusOK, f.cat(http.MethodPost, "/how-translated", body(f.path, f.keyID, "fr")).Code)
	require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/how-translated", body(f.otherPath, f.otherKey, "fr")).Code)
	require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/how-translated", body(f.path, f.keyID, "de")).Code)
	require.Equal(t, http.StatusForbidden, f.cat(http.MethodGet,
		"/segments/"+f.otherKey+"/how-translated?targetLocale=fr&sourcePath="+url.QueryEscape(f.otherPath), "").Code)
	require.Equal(t, http.StatusNotFound, f.cat(http.MethodGet,
		"/segments/"+f.otherKey+"/how-translated?targetLocale=fr&sourcePath="+url.QueryEscape(f.path), "").Code)
}
