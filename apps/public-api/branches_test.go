package main

import (
	"context"
	"errors"
	"net/http"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/stretchr/testify/require"
)

// fakeBranchStore satisfies resourceStore's version branch methods for handler tests.
type fakeBranchStore struct {
	branchErr       error
	branchProjectID string
	branchName      string
	branchTarget    *string
	branchMerge     branchMerge
	branches        []nativeproject.BranchRecord
	branchChanges   []nativeproject.MergeChange
	operation       operations.Operation
	operationErr    error
	operationKey    string
	operationID     string
	replayed        bool
	// earlier is what a merge in the request finds for a repeated idempotency key.
	earlier *operations.Operation
}

func (s *fakeBranchStore) startBranchMerge(_ context.Context, _ principal, projectID, name string, merge branchMerge, key string) (operations.Operation, bool, error) {
	s.branchProjectID, s.branchName, s.branchMerge, s.operationKey = projectID, name, merge, key
	return s.operation, s.replayed, s.operationErr
}

func (s *fakeBranchStore) getOperation(_ context.Context, _ principal, id string) (operations.Operation, error) {
	s.operationID = id
	return s.operation, s.operationErr
}

func (s *fakeBranchStore) cancelOperation(_ context.Context, _ principal, id string) (operations.Operation, error) {
	s.operationID = id
	return s.operation, s.operationErr
}

func (s *fakeBranchStore) listProjectBranches(_ context.Context, _ principal, projectID string) ([]nativeproject.BranchRecord, error) {
	s.branchProjectID = projectID
	return s.branches, s.branchErr
}

func (s *fakeBranchStore) getProjectBranch(_ context.Context, _ principal, projectID, name string) (nativeproject.BranchRecord, error) {
	s.branchProjectID, s.branchName = projectID, name
	return nativeproject.BranchRecord{Name: name, Status: "active"}, s.branchErr
}

func (s *fakeBranchStore) previewBranchMerge(_ context.Context, _ principal, projectID, name string, target *string) ([]nativeproject.MergeChange, error) {
	s.branchProjectID, s.branchName, s.branchTarget = projectID, name, target
	return s.branchChanges, s.branchErr
}

func (s *fakeBranchStore) mergeProjectBranch(_ context.Context, _ principal, projectID, name string, merge branchMerge, key string) (nativeproject.BranchRecord, *operations.Operation, error) {
	s.branchProjectID, s.branchName, s.branchMerge, s.operationKey = projectID, name, merge, key
	return nativeproject.BranchRecord{Name: "main", IsDefault: true, Status: "active"}, s.earlier, s.branchErr
}

func TestProjectBranchRoutes(t *testing.T) {
	memberScopes := authz.EffectivePermissions([]string{"files:read"}, authz.RoleMember)
	managerScopes := authz.EffectivePermissions([]string{"files:read", "files:write"}, authz.RoleLocalizationManager)

	t.Run("lists branches", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.branches = []nativeproject.BranchRecord{{Name: "main", IsDefault: true, Status: "active", KeyCount: 3}}
		w := sendResource(t, resourcePrincipal(memberScopes...), store, http.MethodGet, "/v1/projects/project-1/branches", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, "project-1", store.branchProjectID)
		require.Contains(t, w.Body.String(), `"branches":[{"id":"","projectId":"","name":"main"`)
		require.Contains(t, w.Body.String(), `"keyCount":3`)
	})

	t.Run("reads a branch whose name holds an encoded slash", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(memberScopes...), store, http.MethodGet, "/v1/projects/project-1/branches/release%2F2026-12", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, "release/2026-12", store.branchName)
		require.Contains(t, w.Body.String(), `"branch":{`)
	})

	t.Run("rejects an invalid branch name", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(memberScopes...), store, http.MethodGet, "/v1/projects/project-1/branches/-bad", "")
		require.Equal(t, http.StatusBadRequest, w.Code)
		require.Contains(t, w.Body.String(), `"error":"invalid_branch_name"`)
		require.Empty(t, store.branchName)
	})

	t.Run("maps a missing branch to 404", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.branchErr = &nativeproject.Error{Code: "branch_not_found"}
		w := sendResource(t, resourcePrincipal(memberScopes...), store, http.MethodGet, "/v1/projects/project-1/branches/feature", "")
		require.Equal(t, http.StatusNotFound, w.Code)
		require.Contains(t, w.Body.String(), `"error":"branch_not_found"`)
	})

	t.Run("previews a merge onto a named target", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.branchChanges = []nativeproject.MergeChange{{Kind: "changed", Key: "hello", SourceText: "Hello", Translations: []nativeproject.MergeTranslation{}}}
		w := sendResource(t, resourcePrincipal(memberScopes...), store, http.MethodGet, "/v1/projects/project-1/branches/feature/merge-preview?targetName=release", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.NotNil(t, store.branchTarget)
		require.Equal(t, "release", *store.branchTarget)
		require.Contains(t, w.Body.String(), `"changes":[{"kind":"changed"`)
	})

	t.Run("previews a merge onto the parent", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(memberScopes...), store, http.MethodGet, "/v1/projects/project-1/branches/feature/merge-preview", "")
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Nil(t, store.branchTarget)
	})

	t.Run("merges a branch", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodPost, "/v1/projects/project-1/branches/feature/merge",
			`{"strategy":"use_branch","targetName":"main","deleteAfter":false}`)
		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, "feature", store.branchName)
		require.Equal(t, "use_branch", store.branchMerge.Strategy)
		require.Equal(t, "main", *store.branchMerge.TargetName)
		require.False(t, *store.branchMerge.DeleteAfter)
		require.Contains(t, w.Body.String(), `"branch":{`)
	})

	t.Run("requires a strategy", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodPost, "/v1/projects/project-1/branches/feature/merge", `{}`)
		require.Equal(t, http.StatusBadRequest, w.Code)
		require.Empty(t, store.branchName)
	})

	t.Run("refuses a merge without projects:write", func(t *testing.T) {
		store := &fakeResourceStore{}
		w := sendResource(t, resourcePrincipal(memberScopes...), store, http.MethodPost, "/v1/projects/project-1/branches/feature/merge", `{"strategy":"use_base"}`)
		require.Equal(t, http.StatusForbidden, w.Code)
		require.Empty(t, store.branchName)
	})

	t.Run("maps merge conflicts", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.branchErr = &nativeproject.Error{Code: "has_child_branches"}
		w := sendResource(t, resourcePrincipal(managerScopes...), store, http.MethodPost, "/v1/projects/project-1/branches/feature/merge", `{"strategy":"use_base"}`)
		require.Equal(t, http.StatusConflict, w.Code)
		require.Contains(t, w.Body.String(), `"error":"has_child_branches"`)
	})

	t.Run("refuses external projects", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.branchErr = errProjectNotNative
		w := sendResource(t, resourcePrincipal(memberScopes...), store, http.MethodGet, "/v1/projects/project-1/branches", "")
		require.Equal(t, http.StatusConflict, w.Code)
	})

	t.Run("hides storage errors", func(t *testing.T) {
		store := &fakeResourceStore{}
		store.branchErr = errors.New("database unavailable")
		w := sendResource(t, resourcePrincipal(memberScopes...), store, http.MethodGet, "/v1/projects/project-1/branches", "")
		require.Equal(t, http.StatusServiceUnavailable, w.Code)
		require.NotContains(t, w.Body.String(), "database unavailable")
	})
}

func TestProjectBranchStore(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()

	branches, err := f.store.listProjectBranches(ctx, f.actor, f.project)
	require.NoError(t, err)
	require.Len(t, branches, 1)
	require.Equal(t, nativeproject.DefaultBranchName, branches[0].Name)
	require.True(t, branches[0].IsDefault)

	f.createString(t, "", "greeting", "Hello", nil)
	_, err = nativeproject.CreateBranch(ctx, f.pool, nativeproject.CreateBranchInput{
		OrganizationID:  f.actor.OrganizationID,
		ProjectID:       f.project,
		Name:            "release/2026-12",
		CreatedByUserID: f.actor.UserID,
	})
	require.NoError(t, err)
	f.exec(t, `UPDATE project_translation_keys SET source_text = 'Hello there'
		WHERE project_id = $1 AND branch_name = 'release/2026-12' AND key = 'greeting'`, f.project)

	for name, want := range map[string][]string{
		"":                              {"Hello", "Hello there"},
		nativeproject.DefaultBranchName: {"Hello"},
		"release/2026-12":               {"Hello there"},
	} {
		items, total, err := f.store.listStrings(ctx, f.actor, f.project, stringFilters{Branch: name, Limit: 10})
		require.NoError(t, err)
		require.Equal(t, len(want), total)
		texts := make([]string, 0, len(items))
		for _, item := range items {
			texts = append(texts, item.SourceText)
		}
		require.ElementsMatch(t, want, texts, "strings of branch %q", name)
	}
	_, _, err = f.store.listStrings(ctx, f.actor, f.project, stringFilters{Branch: "missing", Limit: 10})
	require.ErrorIs(t, err, errScreenshotBranchNotFound)

	branch, err := f.store.getProjectBranch(ctx, f.actor, f.project, "release/2026-12")
	require.NoError(t, err)
	require.Equal(t, "active", branch.Status)
	require.Equal(t, 1, branch.KeyCount)

	changes, err := f.store.previewBranchMerge(ctx, f.actor, f.project, "release/2026-12", nil)
	require.NoError(t, err)
	require.Len(t, changes, 1)
	require.Equal(t, "greeting", changes[0].Key)
	require.Equal(t, "Hello there", changes[0].SourceText)

	target, _, err := f.store.mergeProjectBranch(ctx, f.actor, f.project, "release/2026-12", branchMerge{Strategy: "use_branch"}, "")
	require.NoError(t, err)
	require.Equal(t, nativeproject.DefaultBranchName, target.Name)

	var sourceText string
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT source_text FROM project_translation_keys
		WHERE project_id = $1 AND branch_name = $2 AND key = 'greeting'`, f.project, nativeproject.DefaultBranchName).Scan(&sourceText))
	require.Equal(t, "Hello there", sourceText)

	merged, err := f.store.getProjectBranch(ctx, f.actor, f.project, "release/2026-12")
	require.NoError(t, err)
	require.Equal(t, "merged", merged.Status)
	require.NotNil(t, merged.MergedAt)
	require.Equal(t, target.ID, *merged.MergedIntoBranchID)

	_, _, err = f.store.mergeProjectBranch(ctx, f.actor, f.project, "release/2026-12", branchMerge{Strategy: "use_branch"}, "")
	code, ok := nativeproject.AsError(err)
	require.True(t, ok, "%v", err)
	require.Equal(t, "cannot_merge_merged_branch", code)

	_, err = f.store.getProjectBranch(ctx, f.actor, f.project, "missing")
	code, _ = nativeproject.AsError(err)
	require.Equal(t, "branch_not_found", code)

	outsider := f.actor
	outsider.OrganizationID = "00000000-0000-0000-0000-000000000000"
	_, err = f.store.listProjectBranches(ctx, outsider, f.project)
	require.ErrorIs(t, err, errProjectNotFound)
}

func TestProjectBranchKeepsPluralFlagsAndSourceOutdated(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()

	f.createString(t, "", "files.few", "{count} files", nil)
	f.exec(t, `UPDATE project_translation_keys SET plural_category = 'few', plural_target_only = true
		WHERE project_id = $1 AND branch_name = 'main' AND key = 'files.few'`, f.project)
	f.exec(t, `INSERT INTO project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, source_outdated)
		SELECT organization_id, project_id, id, 'pl-PL', '{count} pliki', 'approved', true
		FROM project_translation_keys WHERE project_id = $1 AND branch_name = 'main' AND key = 'files.few'`, f.project)

	_, err := nativeproject.CreateBranch(ctx, f.pool, nativeproject.CreateBranchInput{
		OrganizationID:  f.actor.OrganizationID,
		ProjectID:       f.project,
		Name:            "feature/plurals",
		CreatedByUserID: f.actor.UserID,
	})
	require.NoError(t, err)

	var category *string
	var targetOnly, outdated bool
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT k.plural_category, k.plural_target_only, t.source_outdated
		FROM project_translation_keys k JOIN project_translations t ON t.translation_key_id = k.id
		WHERE k.project_id = $1 AND k.branch_name = 'feature/plurals' AND k.key = 'files.few'`, f.project).
		Scan(&category, &targetOnly, &outdated))
	require.NotNil(t, category)
	require.Equal(t, "few", *category)
	require.True(t, targetOnly)
	require.True(t, outdated)

	// A plural key added on the branch keeps its tags when merged into main.
	f.exec(t, `INSERT INTO project_translation_keys (organization_id, project_id, key, branch_name, source_text,
			normalized_source_text, plural_category, plural_target_only)
		VALUES ($1, $2, 'files.many', 'feature/plurals', '{count} files', '{count} files', 'many', true)`,
		f.actor.OrganizationID, f.project)
	_, _, err = f.store.mergeProjectBranch(ctx, f.actor, f.project, "feature/plurals", branchMerge{Strategy: "use_branch"}, "")
	require.NoError(t, err)

	category = nil
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT plural_category, plural_target_only FROM project_translation_keys
		WHERE project_id = $1 AND branch_name = 'main' AND key = 'files.many'`, f.project).Scan(&category, &targetOnly))
	require.NotNil(t, category)
	require.Equal(t, "many", *category)
	require.True(t, targetOnly)
}

func TestProjectBranchMergeKeepsTranslationsOutdated(t *testing.T) {
	f := newDBFixture(t)
	ctx := t.Context()

	f.createString(t, "", "greeting", "Hello", nil)
	f.createString(t, "", "farewell", "Bye", nil)
	f.exec(t, `INSERT INTO project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
		SELECT organization_id, project_id, id, 'fr-FR', CASE key WHEN 'greeting' THEN 'Bonjour' ELSE 'Salut' END, 'approved'
		FROM project_translation_keys WHERE project_id = $1 AND branch_name = 'main'`, f.project)
	_, err := nativeproject.CreateBranch(ctx, f.pool, nativeproject.CreateBranchInput{
		OrganizationID:  f.actor.OrganizationID,
		ProjectID:       f.project,
		Name:            "feature/copy",
		CreatedByUserID: f.actor.UserID,
	})
	require.NoError(t, err)

	// The branch rewrites the greeting's source and leaves its translation as it was, which flags it
	// as every source writer does.
	f.exec(t, `UPDATE project_translation_keys SET source_text = 'Hello there'
		WHERE project_id = $1 AND branch_name = 'feature/copy' AND key = 'greeting'`, f.project)
	f.exec(t, `UPDATE project_translations t SET source_outdated = true
		FROM project_translation_keys k WHERE k.id = t.translation_key_id
			AND k.project_id = $1 AND k.branch_name = 'feature/copy' AND k.key = 'greeting'`, f.project)
	// The farewell's translation changes on the branch and is still outdated there; main's is too.
	f.exec(t, `UPDATE project_translations t SET text = 'Au revoir', source_outdated = true
		FROM project_translation_keys k WHERE k.id = t.translation_key_id
			AND k.project_id = $1 AND k.branch_name = 'feature/copy' AND k.key = 'farewell'`, f.project)
	f.exec(t, `UPDATE project_translations t SET source_outdated = true
		FROM project_translation_keys k WHERE k.id = t.translation_key_id
			AND k.project_id = $1 AND k.branch_name = 'main' AND k.key = 'farewell'`, f.project)

	_, _, err = f.store.mergeProjectBranch(ctx, f.actor, f.project, "feature/copy", branchMerge{Strategy: "use_branch"}, "")
	require.NoError(t, err)

	outdated := func(key string) (string, bool) {
		var text string
		var flag bool
		require.NoError(t, f.pool.QueryRow(ctx, `SELECT t.text, t.source_outdated FROM project_translations t
			JOIN project_translation_keys k ON k.id = t.translation_key_id
			WHERE k.project_id = $1 AND k.branch_name = 'main' AND k.key = $2`, f.project, key).Scan(&text, &flag))
		return text, flag
	}
	_, greetingOutdated := outdated("greeting")
	require.True(t, greetingOutdated, "main's translation was written for the old source")
	farewell, farewellOutdated := outdated("farewell")
	require.Equal(t, "Au revoir", farewell)
	require.True(t, farewellOutdated, "the branch's translation was outdated")
}
