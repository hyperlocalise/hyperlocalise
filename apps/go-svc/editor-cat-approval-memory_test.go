package main

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/stretchr/testify/require"
)

// seedApprovalMemory attaches a new native memory to the project and returns its id.
func seedApprovalMemory(t *testing.T, scope *testenv.Scope, name, status string, priority int, writable bool) string {
	t.Helper()
	var memoryID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        insert into memories (organization_id, created_by_user_id, name, description, source, status)
        values ($1, $2, $3, '', 'native', $4) returning id::text`,
		scope.OrganizationID, scope.UserID, name, status).Scan(&memoryID))
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_memories (organization_id, project_id, memory_id, priority, writable)
        values ($1,$2,$3,$4,$5)`,
		scope.OrganizationID, scope.ProjectID, memoryID, priority, writable)
	require.NoError(t, err)
	return memoryID
}

type approvalMemoryUnit struct {
	sourceLocale, targetLocale, sourceText, targetText, reviewStatus, externalKey, contextKey string
}

func approvalMemoryUnits(t *testing.T, scope *testenv.Scope, memoryID string) []approvalMemoryUnit {
	t.Helper()
	rows, err := scope.Pool.Query(t.Context(), `
        select source_locale, target_locale, source_text, target_text, review_status,
            coalesce(external_key, ''), context_key
        from memory_entries where memory_id=$1 order by source_text, external_key`, memoryID)
	require.NoError(t, err)
	defer rows.Close()
	units := []approvalMemoryUnit{}
	for rows.Next() {
		var unit approvalMemoryUnit
		require.NoError(t, rows.Scan(&unit.sourceLocale, &unit.targetLocale, &unit.sourceText, &unit.targetText,
			&unit.reviewStatus, &unit.externalKey, &unit.contextKey))
		units = append(units, unit)
	}
	require.NoError(t, rows.Err())
	return units
}

func TestEditorCatApprovalWritesProjectMemoryDatabase(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	ctx := t.Context()
	_, err := scope.Pool.Exec(ctx, `update projects set source_locale='en_US' where id=$1`, scope.ProjectID)
	require.NoError(t, err)
	own := seedApprovalMemory(t, scope, "Project TM", "active", 0, true)
	shared := seedApprovalMemory(t, scope, "Shared TM", "active", 1, false)
	archived := seedApprovalMemory(t, scope, "Old TM", "archived", 2, true)
	file := mustEditorCatSourceFile(t, scope, "en.json")
	greeting := mustEditorCatKey(t, scope, file, "greeting", "Hello")
	farewell := mustEditorCatKey(t, scope, file, "farewell", "Goodbye")
	savePath := editorCatPathFor(scope, "/files/detail/cat/translations")

	// A draft save writes nothing.
	rec := editorCatRequestScope(api, scope, http.MethodPost, savePath,
		`{"sourcePath":"en.json","targetLocale":"fr","externalStringId":"`+greeting+`","text":"Salut"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Empty(t, approvalMemoryUnits(t, scope, own))

	// Save as approved writes the unit into the writable memory only.
	rec = editorCatRequestScope(api, scope, http.MethodPost, savePath,
		`{"sourcePath":"en.json","targetLocale":"fr","externalStringId":"`+greeting+`","text":"Bonjour","approve":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, []approvalMemoryUnit{{
		sourceLocale: "en-US", targetLocale: "fr", sourceText: "Hello", targetText: "Bonjour",
		reviewStatus: "approved", externalKey: greeting + ":fr",
		contextKey: memoryinterchange.ContextKey("greeting", ""),
	}}, approvalMemoryUnits(t, scope, own))
	require.Empty(t, approvalMemoryUnits(t, scope, shared))
	require.Empty(t, approvalMemoryUnits(t, scope, archived))

	// Approving a saved draft through the status route writes it too, and re-approving after an
	// edit updates the same unit.
	rec = editorCatRequestScope(api, scope, http.MethodPost, savePath,
		`{"sourcePath":"en.json","targetLocale":"fr","externalStringId":"`+farewell+`","text":"Au revoir"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	rec = editorCatRequestScope(api, scope, http.MethodPatch, editorCatPathFor(scope, "/files/detail/cat/translations/status"),
		`{"sourcePath":"en.json","targetLocale":"fr","externalStringId":"`+farewell+`","status":"approved"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	rec = editorCatRequestScope(api, scope, http.MethodPost, savePath,
		`{"sourcePath":"en.json","targetLocale":"fr","externalStringId":"`+greeting+`","text":"Bonjour !","approve":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	units := approvalMemoryUnits(t, scope, own)
	require.Len(t, units, 2)
	require.Equal(t, "Au revoir", units[0].targetText)
	require.Equal(t, "Bonjour !", units[1].targetText)

	// A changed source text gets its own unit; the old one gives up the external key.
	_, err = scope.Pool.Exec(ctx, `update project_translation_keys set source_text='Hello there' where id=$1`, greeting)
	require.NoError(t, err)
	rec = editorCatRequestScope(api, scope, http.MethodPost, savePath,
		`{"sourcePath":"en.json","targetLocale":"fr","externalStringId":"`+greeting+`","text":"Bonjour à vous","approve":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	units = approvalMemoryUnits(t, scope, own)
	require.Len(t, units, 3)
	byText := map[string]approvalMemoryUnit{}
	for _, unit := range units {
		byText[unit.sourceText] = unit
	}
	require.Equal(t, "", byText["Hello"].externalKey)
	require.Equal(t, greeting+":fr", byText["Hello there"].externalKey)
}

func TestEditorCatApprovalMemoryFailureStillApprovesDatabase(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	_, err := scope.Pool.Exec(t.Context(), `update projects set source_locale='en' where id=$1`, scope.ProjectID)
	require.NoError(t, err)
	own := seedApprovalMemory(t, scope, "Project TM", "active", 0, true)
	file := mustEditorCatSourceFile(t, scope, "en.json")
	key := mustEditorCatKey(t, scope, file, "greeting", "Hello")
	suffix := strings.ReplaceAll(own, "-", "")
	fn, trigger := "fail_approval_tm_"+suffix, "fail_approval_tm_"+suffix
	_, err = scope.Pool.Exec(t.Context(), `create function `+fn+`() returns trigger language plpgsql as $$ begin raise exception 'tm write failed'; end $$`)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `create trigger `+trigger+` before insert on memory_entries for each row when (new.memory_id = '`+own+`'::uuid) execute function `+fn+`()`)
	require.NoError(t, err)
	t.Cleanup(func() {
		_, _ = scope.Pool.Exec(context.Background(), `drop trigger if exists `+trigger+` on memory_entries`)
		_, _ = scope.Pool.Exec(context.Background(), `drop function if exists `+fn+`()`)
	})
	rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatPathFor(scope, "/files/detail/cat/translations"),
		`{"sourcePath":"en.json","targetLocale":"fr","externalStringId":"`+key+`","text":"Bonjour","approve":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var status string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select status::text from project_translations where translation_key_id=$1 and target_locale='fr'`, key).Scan(&status))
	require.Equal(t, "approved", status)
	require.Empty(t, approvalMemoryUnits(t, scope, own))
}
