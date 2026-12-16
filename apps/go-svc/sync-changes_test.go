package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// syncLogRow is one sync_changes row (HL-1098).
type syncLogRow struct {
	Kind    string
	Branch  string
	Version int64
	Deleted bool
}

// syncLogDB is a pool or any go-svc API's pool interface.
type syncLogDB interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

func lastSyncSeq(t *testing.T, pool syncLogDB) int64 {
	t.Helper()
	var seq int64
	require.NoError(t, pool.QueryRow(t.Context(), `SELECT coalesce(max(seq), 0) FROM sync_changes`).Scan(&seq))
	return seq
}

func syncLogAfter(t *testing.T, pool syncLogDB, projectID string, after int64) []syncLogRow {
	t.Helper()
	rows, err := pool.Query(t.Context(), `SELECT entity_kind, coalesce(branch_name, ''), coalesce(version, 0), deleted
		FROM sync_changes WHERE project_id = $1 AND seq > $2 ORDER BY seq`, projectID, after)
	require.NoError(t, err)
	defer rows.Close()
	var out []syncLogRow
	for rows.Next() {
		var r syncLogRow
		require.NoError(t, rows.Scan(&r.Kind, &r.Branch, &r.Version, &r.Deleted))
		out = append(out, r)
	}
	require.NoError(t, rows.Err())
	return out
}

func TestEditorSaveFeedsTheSyncLog(t *testing.T) {
	api, actor, project, keyID := newEditorCatOriginFixture(t)
	mark := lastSyncSeq(t, api.pool)
	body := `{"sourcePath":"en.json","targetLocale":"fr","externalStringId":"` + keyID + `","text":"Sauvegarder","approve":false}`
	_, status, err := api.saveTranslation(httptest.NewRequest("POST", "/", strings.NewReader(body)), actor, project)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, status)
	require.Equal(t, []syncLogRow{{Kind: "translation", Branch: "main", Version: 2}}, syncLogAfter(t, api.pool, project.ID, mark))
}

// Branch create clones keys and translations into the new branch; merge writes the parent.
func TestBranchCloneAndMergeFeedTheSyncLog(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	api := &projectAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	ctx := t.Context()
	var fileID string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		insert into repository_source_files (organization_id, project_id, source_path, branch_name)
		values ($1, $2, 'lang/en.json', 'main') returning id::text`, scope.OrganizationID, scope.ProjectID).Scan(&fileID))
	var keyID string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		insert into project_translation_keys (
			organization_id, project_id, repository_source_file_id, key, branch_name, source_text, normalized_source_text
		) values ($1, $2, $3, 'greeting', 'main', 'Hello', 'hello') returning id::text`,
		scope.OrganizationID, scope.ProjectID, fileID).Scan(&keyID))
	_, err := scope.Pool.Exec(ctx, `
		insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin)
		values ($1, $2, $3, 'fr', 'Bonjour', 'approved', 'manual', 'human')`, scope.OrganizationID, scope.ProjectID, keyID)
	require.NoError(t, err)

	mark := lastSyncSeq(t, scope.Pool)
	created := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches"), map[string]any{
		"name": "feature", "baseBranchName": "main",
	})
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())
	require.ElementsMatch(t, []syncLogRow{
		{Kind: "translation_key", Branch: "feature", Version: 1},
		{Kind: "translation", Branch: "feature", Version: 1},
	}, syncLogAfter(t, scope.Pool, scope.ProjectID, mark))

	_, err = scope.Pool.Exec(ctx, `
		update project_translation_keys set source_text = 'Hi', normalized_source_text = 'hi'
		where project_id = $1 and branch_name = 'feature'`, scope.ProjectID)
	require.NoError(t, err)
	mark = lastSyncSeq(t, scope.Pool)
	merged := projectMutationRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/branches/feature/merge"), map[string]any{
		"strategy": "use_branch",
	})
	require.Equal(t, http.StatusOK, merged.Code, merged.Body.String())
	changes := syncLogAfter(t, scope.Pool, scope.ProjectID, mark)
	require.Contains(t, changes, syncLogRow{Kind: "translation_key", Branch: "main", Version: 2}, "merge rewrites the parent key")
	for _, c := range changes {
		require.NotEqual(t, "reset", c.Kind, "a one-key merge stays under the threshold")
	}
}

// syncActorRow is the entity kind and actor of one sync_changes row (HL-1105).
type syncActorRow struct {
	Kind        string
	ActorKind   string
	ActorUserID string
}

func syncActorsAfter(t *testing.T, pool syncLogDB, projectID string, after int64) []syncActorRow {
	t.Helper()
	rows, err := pool.Query(t.Context(), `SELECT entity_kind, coalesce(actor_kind, ''), coalesce(actor_user_id::text, '')
		FROM sync_changes WHERE project_id = $1 AND seq > $2 ORDER BY seq`, projectID, after)
	require.NoError(t, err)
	defer rows.Close()
	var out []syncActorRow
	for rows.Next() {
		var r syncActorRow
		require.NoError(t, rows.Scan(&r.Kind, &r.ActorKind, &r.ActorUserID))
		out = append(out, r)
	}
	require.NoError(t, rows.Err())
	return out
}

// Editor writes name the person who made them, including ones that ran outside a transaction
// before HL-1105.
func TestEditorWritesNameTheirActorInTheSyncLog(t *testing.T) {
	api, actor, project, keyID := newEditorCatOriginFixture(t)
	call := func(handler func(*http.Request, editorCatActor, editorCatProject) (any, int, error), body string) {
		t.Helper()
		_, status, err := handler(httptest.NewRequest("POST", "/", strings.NewReader(body)), actor, project)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, status)
	}
	mark := lastSyncSeq(t, api.pool)
	call(api.setHidden, `{"sourcePath":"en.json","externalStringIds":["`+keyID+`"],"isHidden":true}`)
	call(api.saveComment, `{"sourcePath":"en.json","targetLocale":"fr","externalStringId":"`+keyID+`","text":"Check this"}`)
	call(api.setLocked, `{"sourcePath":"en.json","targetLocale":"fr","externalStringIds":["`+keyID+`"],"isLocked":true}`)
	user := func(kind string) syncActorRow {
		return syncActorRow{Kind: kind, ActorKind: "user", ActorUserID: actor.userID}
	}
	require.Equal(t, []syncActorRow{user("translation_key"), user("translation_comment"), user("segment_lock")},
		syncActorsAfter(t, api.pool, project.ID, mark))
}
