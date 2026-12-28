package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestParseEditorCatTranslatedByQualifier(t *testing.T) {
	userID := uuid.NewString()
	require.Equal(t, "agent", parseEditorCatTranslatedByQualifier(" agent "))
	require.Equal(t, "user:"+userID, parseEditorCatTranslatedByQualifier("user:"+userID))
	require.Equal(t, "user:"+userID, parseEditorCatTranslatedByQualifier("user:"+strings.ToUpper(userID)))
	require.Equal(t, "job:job_abc-123", parseEditorCatTranslatedByQualifier("job:job_abc-123"))
	require.Empty(t, parseEditorCatTranslatedByQualifier(""))
	require.Empty(t, parseEditorCatTranslatedByQualifier("user:not-a-uuid"))
	require.Empty(t, parseEditorCatTranslatedByQualifier("job:"))
	require.Empty(t, parseEditorCatTranslatedByQualifier("job:bad id;"))
	require.Empty(t, parseEditorCatTranslatedByQualifier("machine"))
}

func TestParseEditorCatQueueQueryTranslatedBy(t *testing.T) {
	userID := uuid.NewString()
	query, err := parseEditorCatQueueQuery(url.Values{
		"sourcePath": {"*"}, "targetLocale": {"fr"},
		"queueFilter": {"translated_by"}, "queueFilterQualifier": {"user:" + userID},
	})
	require.NoError(t, err)
	require.Equal(t, "translated_by", query.queueFilter)
	require.Equal(t, "user:"+userID, query.queueFilterQualifier)

	query, err = parseEditorCatQueueQuery(url.Values{
		"sourcePath": {"a.json"}, "targetLocale": {"fr"},
		"queueFilter": {"translated_by"}, "queueFilterQualifier": {"spelling"},
	})
	require.NoError(t, err)
	require.Empty(t, query.queueFilterQualifier)
}

func TestEditorCatTranslatedBySQL(t *testing.T) {
	require.True(t, editorCatQueueNeedsLocale(editorCatQueueQuery{queueFilter: "translated_by"}))

	where, args := appendEditorCatQueueFilterSQL("where org=$1 and project=$2", []any{"org", "proj"}, editorCatQueueQuery{
		targetLocale: "fr", queueFilter: "translated_by", queueFilterQualifier: "job:job_1",
	}, 1, 2)
	require.Equal(t, []any{"org", "proj", "fr", "job_1"}, args)
	require.Contains(t, where, "left join lateral")
	require.Contains(t, where, "a.source_job_id = $4")

	userID := uuid.NewString()
	where, args = appendEditorCatQueueFilterSQL("where org=$1 and project=$2", []any{"org", "proj"}, editorCatQueueQuery{
		targetLocale: "fr", queueFilter: "translated_by", queueFilterQualifier: "user:" + userID,
	}, 1, 2)
	require.Equal(t, []any{"org", "proj", "fr", userID}, args)
	require.Contains(t, where, "a.actor_user_id = $4::uuid")

	where, args = appendEditorCatQueueFilterSQL("where org=$1 and project=$2", []any{"org", "proj"}, editorCatQueueQuery{
		targetLocale: "fr", queueFilter: "translated_by",
	}, 1, 2)
	require.Equal(t, []any{"org", "proj", "fr"}, args)
	require.NotContains(t, where, "left join lateral")
}

type editorCatTranslatedByRevision struct {
	text, provenance, actorKind, actorUserID, jobID string
	at                                              time.Time
}

func mustEditorCatTranslatedByString(
	t *testing.T, scope *testenv.Scope, fileID, key, provenance, jobID string, revisions ...editorCatTranslatedByRevision,
) {
	t.Helper()
	ctx := t.Context()
	keyID := mustEditorCatKey(t, scope, fileID, key, key)
	text := key + " fr"
	if len(revisions) > 0 {
		text = revisions[len(revisions)-1].text
	}
	translationID := mustEditorCatTranslation(t, scope, keyID, "fr", text, "needs_review")
	_, err := scope.Pool.Exec(ctx, `update project_translations set provenance=$2::project_translation_provenance, source_job_id=nullif($3, '') where id=$1`,
		translationID, provenance, jobID)
	require.NoError(t, err)
	for _, revision := range revisions {
		_, err := scope.Pool.Exec(ctx, `
            insert into project_translation_revisions (
                organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
                provenance, source_job_id, actor_kind, actor_user_id, created_at
            ) values ($1, $2, $3, $4, 'fr', $5, 'needs_review', $6::project_translation_provenance,
                nullif($7, ''), $8, nullif($9, '')::uuid, $10)`,
			scope.OrganizationID, scope.ProjectID, translationID, keyID, revision.text, revision.provenance,
			revision.jobID, revision.actorKind, revision.actorUserID, revision.at)
		require.NoError(t, err)
	}
}

func editorCatTranslatedByKeys(t *testing.T, api *editorCatAPI, scope *testenv.Scope, sourcePath, qualifier string) []string {
	t.Helper()
	query := url.Values{"sourcePath": {sourcePath}, "targetLocale": {"fr"}, "queueFilter": {"translated_by"}}
	if qualifier != "" {
		query.Set("queueFilterQualifier", qualifier)
	}
	return editorCatQueueKeys(t, api, scope, query)
}

// editorCatQueueKeys are the keys of the strings a queue request lists, sorted.
func editorCatQueueKeys(t *testing.T, api *editorCatAPI, scope *testenv.Scope, query url.Values) []string {
	t.Helper()
	rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/queue?"+query.Encode()), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		ContentEditorQueue editorCatQueueFile `json:"contentEditorQueue"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	keys := make([]string, 0, len(body.ContentEditorQueue.Segments))
	for _, segment := range body.ContentEditorQueue.Segments {
		keys = append(keys, segment.Key)
	}
	slices.Sort(keys)
	return keys
}

func TestEditorCatQueueTranslatedByFilter(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	ctx := t.Context()
	otherUserID := uuid.NewString()
	_, err := scope.Pool.Exec(ctx, `insert into users (id, workos_user_id, email) values ($1, $2, $3)`,
		otherUserID, "user_"+otherUserID, otherUserID+"@example.com")
	require.NoError(t, err)
	t.Cleanup(func() { _, _ = scope.Pool.Exec(t.Context(), `delete from users where id=$1`, otherUserID) })
	jobID, otherJobID := "job_"+uuid.NewString()[:8], "job_"+uuid.NewString()[:8]
	for _, id := range []string{jobID, otherJobID} {
		_, err := scope.Pool.Exec(ctx, `
            insert into jobs (id, organization_id, project_id, kind, status, input_payload)
            values ($1, $2, $3, 'translation', 'succeeded', '{}'::jsonb)`, id, scope.OrganizationID, scope.ProjectID)
		require.NoError(t, err)
	}

	base := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	at := func(minutes int) time.Time { return base.Add(time.Duration(minutes) * time.Minute) }
	fileA := mustEditorCatSourceFile(t, scope, "a.json")
	fileB := mustEditorCatSourceFile(t, scope, "b.json")

	// Written by the job, then approved unchanged by the member: the job is still the author.
	mustEditorCatTranslatedByString(t, scope, fileA, "job.approved", "manual", jobID,
		editorCatTranslatedByRevision{text: "Bonjour", provenance: "translation_job", actorKind: "system", jobID: jobID, at: at(1)},
		editorCatTranslatedByRevision{text: "Bonjour", provenance: "manual", actorKind: "user", actorUserID: scope.UserID, jobID: jobID, at: at(2)},
	)
	// Written by the job, then edited by the member: the member is the author.
	mustEditorCatTranslatedByString(t, scope, fileA, "member.edited", "manual", jobID,
		editorCatTranslatedByRevision{text: "Salut", provenance: "translation_job", actorKind: "system", jobID: jobID, at: at(1)},
		editorCatTranslatedByRevision{text: "Coucou", provenance: "manual", actorKind: "user", actorUserID: scope.UserID, jobID: jobID, at: at(2)},
	)
	// Edited by the member, then reverted by another member to the job's text: the other member.
	mustEditorCatTranslatedByString(t, scope, fileB, "other.reverted", "manual", otherJobID,
		editorCatTranslatedByRevision{text: "Oui", provenance: "translation_job", actorKind: "system", jobID: otherJobID, at: at(1)},
		editorCatTranslatedByRevision{text: "Ouais", provenance: "manual", actorKind: "user", actorUserID: scope.UserID, at: at(2)},
		editorCatTranslatedByRevision{text: "Oui", provenance: "manual", actorKind: "user", actorUserID: otherUserID, at: at(3)},
	)
	// Written by the agent in chat.
	mustEditorCatTranslatedByString(t, scope, fileB, "agent.chat", "agent", "",
		editorCatTranslatedByRevision{text: "Non", provenance: "agent", actorKind: "agent", at: at(1)},
	)
	// Written by the other job before revisions were recorded.
	mustEditorCatTranslatedByString(t, scope, fileB, "legacy.job", "translation_job", otherJobID)
	// Imported: nobody in particular.
	mustEditorCatTranslatedByString(t, scope, fileA, "imported", "import", "",
		editorCatTranslatedByRevision{text: "Importé", provenance: "import", actorKind: "system", at: at(1)},
	)
	// Untranslated.
	mustEditorCatKey(t, scope, fileA, "untranslated", "Untranslated")

	for _, tc := range []struct {
		name, qualifier string
		allFiles        []string
		fileA           []string
	}{
		{"any", "", []string{"agent.chat", "imported", "job.approved", "legacy.job", "member.edited", "other.reverted"}, []string{"imported", "job.approved", "member.edited"}},
		{"member", "user:" + scope.UserID, []string{"member.edited"}, []string{"member.edited"}},
		{"other member", "user:" + otherUserID, []string{"other.reverted"}, []string{}},
		{"agent", "agent", []string{"agent.chat", "job.approved", "legacy.job"}, []string{"job.approved"}},
		{"job", "job:" + jobID, []string{"job.approved"}, []string{"job.approved"}},
		{"other job", "job:" + otherJobID, []string{"legacy.job"}, []string{}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.Equal(t, tc.allFiles, editorCatTranslatedByKeys(t, api, scope, "*", tc.qualifier))
			require.Equal(t, tc.fileA, editorCatTranslatedByKeys(t, api, scope, "a.json", tc.qualifier))
		})
	}
}

func TestEditorCatQueueCombinesQuickFilters(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	ctx := t.Context()
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	at := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	add := func(key, author, origin, status string, tags []string, query bool) {
		revision := editorCatTranslatedByRevision{text: key + " fr", provenance: "agent", actorKind: "agent", at: at}
		if author == "member" {
			revision.provenance, revision.actorKind, revision.actorUserID = "manual", "user", scope.UserID
		}
		mustEditorCatTranslatedByString(t, scope, fileID, key, revision.provenance, "", revision)
		_, err := scope.Pool.Exec(ctx, `
            update project_translations t set origin=$3::project_translation_origin, status=$4::project_translation_status
            from project_translation_keys k
            where k.id = t.translation_key_id and k.project_id=$1 and k.key=$2`, scope.ProjectID, key, origin, status)
		require.NoError(t, err)
		_, err = scope.Pool.Exec(ctx, `update project_translation_keys set tags=$3 where project_id=$1 and key=$2`, scope.ProjectID, key, tags)
		require.NoError(t, err)
		if query {
			_, err = scope.Pool.Exec(ctx, `
                insert into project_translation_comments (
                    organization_id, project_id, translation_key_id, target_locale, text, type, issue_type, status
                ) select organization_id, project_id, id, 'fr', 'What is this?', 'issue', 'context_request', 'unresolved'
                from project_translation_keys where project_id=$1 and key=$2`, scope.ProjectID, key)
			require.NoError(t, err)
		}
	}
	add("agent.query", "agent", "machine", "needs_review", []string{"checkout"}, true)
	add("agent.query.legal", "agent", "machine", "needs_review", []string{"checkout", "legal"}, true)
	add("agent.query.approved", "agent", "machine", "approved", []string{}, true)
	add("agent.quiet", "agent", "machine", "needs_review", []string{}, false)
	add("member.query", "member", "human", "needs_review", []string{}, true)

	for _, tc := range []struct {
		name, filter, advanced string
		want                   []string
	}{
		{"status and queries", "needs_review", `{"queries":"any"}`, []string{"agent.query", "agent.query.legal", "member.query"}},
		{"status, query type and author", "needs_review", `{"queries":"context_request","translatedBy":"agent"}`, []string{"agent.query", "agent.query.legal"}},
		{"another query type", "needs_review", `{"queries":"source_mistake"}`, []string{}},
		{"without a status", "has_issues", `{"translatedBy":"agent","origin":"machine","machineTranslated":"agent"}`, []string{"agent.query", "agent.query.approved", "agent.query.legal"}},
		{"origin and author that exclude each other", "all", `{"translatedBy":"agent","origin":"human"}`, []string{}},
		{"with a label left out", "needs_review", `{"queries":"any","translatedBy":"agent","excludeLabelMode":"exclude_any","excludeLabelIds":["legal"]}`, []string{"agent.query"}},
		{"a value the filter does not know is ignored", "reviewed", `{"origin":"spelling"}`, []string{"agent.query.approved"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.Equal(t, tc.want, editorCatQueueKeys(t, api, scope, url.Values{
				"sourcePath": {"a.json"}, "targetLocale": {"fr"}, "queueFilter": {tc.filter}, "queueAdvanced": {tc.advanced},
			}))
		})
	}
}
