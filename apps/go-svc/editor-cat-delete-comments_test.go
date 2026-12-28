package main

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

func TestEditorCatDeleteCommentsOfStrings(t *testing.T) {
	type fixture struct {
		api                  *editorCatAPI
		scope                *testenv.Scope
		title, button, other string
	}
	comment := func(t *testing.T, f fixture, keyID, locale, kind, text, parentID string, resolved bool) string {
		t.Helper()
		id := uuid.NewString()
		_, err := f.scope.Pool.Exec(t.Context(), `
            insert into project_translation_comments (
                id, organization_id, project_id, translation_key_id, target_locale, type, status, text, author_user_id,
                parent_id, resolved_at
            ) values ($1, $2, $3, $4, $5, $6::project_translation_comment_type, case when $6 = 'issue' then 'unresolved' end, $7, $8, nullif($9, '')::uuid,
                case when $10 then now() end)`,
			id, f.scope.OrganizationID, f.scope.ProjectID, keyID, locale, kind, text, f.scope.UserID, parentID, resolved)
		require.NoError(t, err)
		return id
	}
	// Two strings with an open and a resolved thread, and what has to stay whatever is chosen.
	setUp := func(t *testing.T) fixture {
		api, scope := editorCatTestAPI(t, "localization_manager")
		file := mustEditorCatSourceFile(t, scope, "a.json")
		f := fixture{
			api: api, scope: scope,
			title:  mustEditorCatKey(t, scope, file, "title", "Welcome"),
			button: mustEditorCatKey(t, scope, file, "button", "Save"),
			other:  mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "b.json"), "other", "Other"),
		}
		open := comment(t, f, f.title, "fr", "comment", "open", "", false)
		comment(t, f, f.title, "fr", "comment", "open reply", open, false)
		resolved := comment(t, f, f.button, "fr", "comment", "resolved", "", true)
		comment(t, f, f.button, "fr", "comment", "resolved reply", resolved, false)
		comment(t, f, f.title, "de", "comment", "german", "", true)
		comment(t, f, f.title, "fr", "issue", "old query", "", true)
		comment(t, f, f.other, "fr", "comment", "other file", "", true)
		return f
	}
	post := func(t *testing.T, f fixture, rest string) (int, string) {
		t.Helper()
		rec := editorCatRequestScope(f.api, f.scope, http.MethodPost, editorCatPathFor(f.scope, "/files/detail/cat/strings/comments/delete"),
			fmt.Sprintf(`{"sourcePath":"a.json","externalStringIds":["%s"]%s}`, strings.Join([]string{f.title, f.button, f.other}, `","`), rest))
		return rec.Code, rec.Body.String()
	}
	texts := func(t *testing.T, f fixture, query string, args ...any) []string {
		t.Helper()
		rows, err := f.scope.Pool.Query(t.Context(), query, args...)
		require.NoError(t, err)
		found, err := pgx.CollectRows(rows, pgx.RowTo[string])
		require.NoError(t, err)
		return found
	}
	comments := func(t *testing.T, f fixture) []string {
		return texts(t, f, `select text from project_translation_comments where project_id=$1`, f.scope.ProjectID)
	}
	everything := []string{"open", "open reply", "resolved", "resolved reply", "german", "old query", "other file"}

	t.Run("deletes every thread of the strings in one language and file", func(t *testing.T) {
		f := setUp(t)
		code, body := post(t, f, `,"targetLocale":"fr","onlyResolved":false`)
		require.Equal(t, http.StatusOK, code, body)
		require.JSONEq(t, `{"deletedCount":4}`, body)
		require.ElementsMatch(t, []string{"german", "old query", "other file"}, comments(t, f))

		// Open editors drop each comment, and the activity log keeps who did it to which strings.
		require.Equal(t, []string{"4"}, texts(t, f, `select count(*)::text from sync_changes
            where project_id=$1 and entity_kind='translation_comment' and deleted`, f.scope.ProjectID))
		require.Equal(t, []string{"2"}, texts(t, f, `select payload->>'itemCount' from organization_activity_events
            where organization_id=$1 and event_type='string_segment_comments_deleted'`, f.scope.OrganizationID))
	})

	t.Run("deletes only resolved threads, with their replies", func(t *testing.T) {
		f := setUp(t)
		code, body := post(t, f, `,"targetLocale":"fr","onlyResolved":true`)
		require.Equal(t, http.StatusOK, code, body)
		require.JSONEq(t, `{"deletedCount":2}`, body)
		require.ElementsMatch(t, []string{"open", "open reply", "german", "old query", "other file"}, comments(t, f))

		// Nothing is left to delete, so nothing is logged.
		code, body = post(t, f, `,"targetLocale":"fr","onlyResolved":true`)
		require.Equal(t, http.StatusOK, code, body)
		require.JSONEq(t, `{"deletedCount":0}`, body)
		require.Len(t, texts(t, f, `select id::text from organization_activity_events
            where organization_id=$1 and event_type='string_segment_comments_deleted'`, f.scope.OrganizationID), 1)
	})

	t.Run("deletes the notifications that quote a deleted comment", func(t *testing.T) {
		f := newTaskFixture(t, "localization_manager")
		taskID := f.mustTask(t, taskSeed{step: "edit"})
		editor := fixture{api: f.editor, scope: f.scope, title: f.keyID}
		gone := comment(t, editor, f.keyID, "fr", "comment", "gone", "", true)
		stays := comment(t, editor, f.keyID, "fr", "comment", "stays", "", false)
		for _, id := range []string{gone, stays} {
			_, err := f.scope.Pool.Exec(t.Context(), `
                insert into issue_notifications (organization_id, project_id, job_id, recipient_user_id, type, payload, dedupe_key)
                values ($1, $2, $3, $4, 'comment', jsonb_build_object('commentId', $5::text), $5::text)`,
				f.scope.OrganizationID, f.scope.ProjectID, taskID, f.scope.UserID, id)
			require.NoError(t, err)
		}
		rec := editorCatRequestScope(f.editor, f.scope, http.MethodPost, editorCatPathFor(f.scope, "/files/detail/cat/strings/comments/delete"),
			`{"sourcePath":"`+f.path+`","targetLocale":"fr","externalStringIds":["`+f.keyID+`"],"onlyResolved":true}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Equal(t, []string{stays}, texts(t, editor, `select payload->>'commentId' from issue_notifications where project_id=$1`, f.scope.ProjectID))
	})

	t.Run("refuses a request that does not say what to delete", func(t *testing.T) {
		f := setUp(t)
		for _, rest := range []string{``, `,"targetLocale":"fr"`, `,"onlyResolved":false`, `,"targetLocale":" ","onlyResolved":false`} {
			code, body := post(t, f, rest)
			require.Equal(t, http.StatusBadRequest, code, rest+body)
		}
		require.ElementsMatch(t, everything, comments(t, f))
	})

	t.Run("does not delete comments on a protected branch", func(t *testing.T) {
		f := setUp(t)
		_, err := f.scope.Pool.Exec(t.Context(), `
            insert into project_branches (id, organization_id, project_id, name, status, is_protected)
            values ($1, $2, $3, 'main', 'active', true)
            on conflict (project_id, name) where status = 'active' do update set is_protected=true`,
			uuid.NewString(), f.scope.OrganizationID, f.scope.ProjectID)
		require.NoError(t, err)
		code, body := post(t, f, `,"targetLocale":"fr","onlyResolved":false`)
		require.Equal(t, http.StatusConflict, code, body)
		require.ElementsMatch(t, everything, comments(t, f))
	})
}
