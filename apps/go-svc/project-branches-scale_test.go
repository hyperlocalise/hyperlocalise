package main

import (
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// A branch operation sends PostgreSQL the same number of statements for 4 times the strings. One
// statement for each string made a merge of 4,000 changed strings take over 20 seconds (HL-1137).
// The inputs fit in one group of the merge.
func TestProjectBranchStatementsDoNotGrowWithStrings(t *testing.T) {
	testenv.Require(t)
	const few, many = 20, 80
	small, large := countBranchStatements(t, few), countBranchStatements(t, many)
	for operation, count := range small {
		require.Equal(t, count.RoundTrips, large[operation].RoundTrips,
			"%s: %d strings and %d strings take the same number of statements", operation, few, many)
	}
}

// countBranchStatements creates, syncs and merges branches of a project with n strings. Each
// operation changes, adds and removes strings, and sends approved translations to review.
func countBranchStatements(t *testing.T, n int) map[string]testenv.StatementCount {
	t.Helper()
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	pool, statements := testenv.PoolWithConnections(t, 1)
	ctx := t.Context()
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := scope.Pool.Exec(ctx, sql, args...)
		require.NoError(t, err)
	}
	changeStrings := func(branch, suffix string) {
		t.Helper()
		exec(`
			update project_translation_keys set source_text = source_text || $3, updated_at = now()
			where project_id = $1 and branch_name = $2`, scope.ProjectID, branch, suffix)
		exec(`
			update project_translations t
			set text = case when t.target_locale = 'fr' then t.text || $3 else t.text end, source_outdated = true, updated_at = now()
			from project_translation_keys k
			where k.id = t.translation_key_id and k.project_id = $1 and k.branch_name = $2`,
			scope.ProjectID, branch, suffix)
		exec(`
			insert into project_translation_keys (
				organization_id, project_id, repository_source_file_id, key, branch_name, source_text, normalized_source_text
			)
			select $1, $2, f.id, 'added' || $4 || i, $3, 'Added', 'added'
			from repository_source_files f, generate_series(1, $5::int) i
			where f.project_id = $2 and f.branch_name = $3`,
			scope.OrganizationID, scope.ProjectID, branch, suffix, n)
	}
	exec(`update projects set approved_translations_on_source_change = 'needs_review' where id = $1`, scope.ProjectID)
	exec(`
		insert into repository_source_files (organization_id, project_id, source_path, branch_name)
		values ($1, $2, 'lang/en.json', 'main')`, scope.OrganizationID, scope.ProjectID)
	exec(`
		insert into project_translation_keys (
			organization_id, project_id, repository_source_file_id, key, branch_name, source_text, normalized_source_text
		)
		select $1, $2, f.id, kind || i, 'main', 'Text', 'text'
		from repository_source_files f, unnest(array['kept', 'removed']) kind, generate_series(1, $3::int) i
		where f.project_id = $2`, scope.OrganizationID, scope.ProjectID, n)
	exec(`
		insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, reviewed_at)
		select organization_id, project_id, id, locale, 'Text ' || locale, 'approved', now()
		from project_translation_keys, unnest(array['fr', 'de']) locale
		where project_id = $1`, scope.ProjectID)

	counts := map[string]testenv.StatementCount{}
	main := "main"
	counts["create"] = statements.During(func() {
		_, err := nativeproject.CreateBranch(ctx, pool, nativeproject.CreateBranchInput{
			OrganizationID: scope.OrganizationID, ProjectID: scope.ProjectID, Name: "feature", BaseBranchName: &main,
			CreatedByUserID: scope.UserID,
		})
		require.NoError(t, err)
	})
	changeStrings("main", "-sync")
	counts["sync"] = statements.During(func() {
		_, err := nativeproject.SyncBranch(ctx, pool, nativeproject.SyncBranchInput{ProjectID: scope.ProjectID, Name: "feature", Strategy: "use_base"})
		require.NoError(t, err)
	})
	changeStrings("feature", "-merge")
	exec(`
		delete from project_translation_keys
		where project_id = $1 and branch_name = 'feature' and key like 'removed%'`, scope.ProjectID)
	counts["merge"] = statements.During(func() {
		_, _, err := nativeproject.MergeBranch(ctx, pool, nativeproject.MergeBranchInput{
			ProjectID: scope.ProjectID, SourceName: "feature", Strategy: "use_branch",
			PropagateRemovals: true, ActorUserID: scope.UserID,
		})
		require.NoError(t, err)
	})

	var changed, added, hidden, inReview int
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select count(*) filter (where key like 'kept%' and source_text = 'Text-sync-merge'),
			count(*) filter (where key like 'added%'),
			count(*) filter (where key like 'removed%' and is_hidden),
			(select count(*) from project_translations where project_id = $1 and target_locale = 'de' and status = 'needs_review')
		from project_translation_keys where project_id = $1`, scope.ProjectID).Scan(&changed, &added, &hidden, &inReview))
	require.Equal(t, n, changed, "every changed string is merged")
	require.Equal(t, 2*n, added, "every added string is merged")
	require.Equal(t, n, hidden, "every removed string is hidden")
	require.Equal(t, n, inReview, "approved translations of changed strings go to review")
	return counts
}

// A merge larger than one group writes every string, and strings that share a key, which only ones
// in no file can, are each written.
func TestProjectBranchMergeWritesEveryGroup(t *testing.T) {
	testenv.Require(t)
	const n = 2500
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	ctx := t.Context()
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := scope.Pool.Exec(ctx, sql, args...)
		require.NoError(t, err)
	}
	exec(`
		insert into project_translation_keys (organization_id, project_id, key, branch_name, source_text, normalized_source_text)
		select $1, $2, 'key' || i, 'main', 'Text', 'text' from generate_series(1, $3::int) i`,
		scope.OrganizationID, scope.ProjectID, n)
	main := "main"
	_, err := nativeproject.CreateBranch(ctx, scope.Pool, nativeproject.CreateBranchInput{
		OrganizationID: scope.OrganizationID, ProjectID: scope.ProjectID, Name: "feature", BaseBranchName: &main,
	})
	require.NoError(t, err)
	exec(`
		update project_translation_keys set source_text = 'New', updated_at = now()
		where project_id = $1 and branch_name = 'feature'`, scope.ProjectID)
	exec(`
		insert into project_translation_keys (organization_id, project_id, key, branch_name, source_text, normalized_source_text)
		select $1, $2, 'twice', 'feature', 'Twice', 'twice' from generate_series(1, 2)`,
		scope.OrganizationID, scope.ProjectID)
	_, _, err = nativeproject.MergeBranch(ctx, scope.Pool, nativeproject.MergeBranchInput{
		ProjectID: scope.ProjectID, SourceName: "feature", Strategy: "use_branch",
	})
	require.NoError(t, err)
	var changed, twice, total int
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select count(*) filter (where source_text = 'New'), count(*) filter (where key = 'twice'), count(*)
		from project_translation_keys where project_id = $1`, scope.ProjectID).Scan(&changed, &twice, &total))
	require.Equal(t, n, changed)
	require.Equal(t, 1, twice, "the second string with a key meets the one the first wrote")
	require.Equal(t, n+1, total)
}

// Paths and keys can hold any text, so a path and a key joined together can read like another
// string's. Each string's comments still move to that same string.
func TestProjectBranchMergeKeepsLookalikeStringsApart(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	ctx := t.Context()
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := scope.Pool.Exec(ctx, sql, args...)
		require.NoError(t, err)
	}
	for path, key := range map[string]string{"a.json": "b.json::c", "a.json::b.json": "c"} {
		exec(`
			with file as (
				insert into repository_source_files (organization_id, project_id, source_path, branch_name)
				values ($1, $2, $3, 'main') returning id
			)
			insert into project_translation_keys (
				organization_id, project_id, repository_source_file_id, key, branch_name, source_text, normalized_source_text
			)
			select $1, $2, id, $4, 'main', 'Text', 'text' from file`,
			scope.OrganizationID, scope.ProjectID, path, key)
	}
	main := "main"
	_, err := nativeproject.CreateBranch(ctx, scope.Pool, nativeproject.CreateBranchInput{
		OrganizationID: scope.OrganizationID, ProjectID: scope.ProjectID, Name: "feature", BaseBranchName: &main,
	})
	require.NoError(t, err)
	exec(`
		update project_translation_keys set source_text = 'New ' || key, updated_at = now()
		where project_id = $1 and branch_name = 'feature'`, scope.ProjectID)
	exec(`
		insert into project_translation_comments (organization_id, project_id, translation_key_id, target_locale, text)
		select organization_id, project_id, id, 'fr', key from project_translation_keys
		where project_id = $1 and branch_name = 'feature'`, scope.ProjectID)
	_, _, err = nativeproject.MergeBranch(ctx, scope.Pool, nativeproject.MergeBranchInput{
		ProjectID: scope.ProjectID, SourceName: "feature", Strategy: "use_branch",
	})
	require.NoError(t, err)
	var texts, comments int
	require.NoError(t, scope.Pool.QueryRow(ctx, `
		select count(*) filter (where k.source_text = 'New ' || k.key), count(*) filter (where c.text = k.key)
		from project_translation_keys k
		left join project_translation_comments c on c.translation_key_id = k.id
		where k.project_id = $1`, scope.ProjectID).Scan(&texts, &comments))
	require.Equal(t, 2, texts, "each string takes its own text")
	require.Equal(t, 2, comments, "each comment stays with its string")
}
