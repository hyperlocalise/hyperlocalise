package nativeproject

import (
	"context"
	"math/rand/v2"
	"slices"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// seedChangedBranches makes the branches "feature" and "other" from main, and then changes all three at
// random.
func seedChangedBranches(t *testing.T) *testenv.Scope {
	t.Helper()
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
	ctx := t.Context()
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := scope.Pool.Exec(ctx, sql, args...)
		require.NoError(t, err)
	}
	const strings = 1500
	exec(`
		insert into repository_source_files (organization_id, project_id, source_path, branch_name)
		values ($1, $2, 'en.json', 'main')`, scope.OrganizationID, scope.ProjectID)
	// Every tenth string is in no file.
	exec(`
		insert into project_translation_keys (
			organization_id, project_id, repository_source_file_id, key, branch_name, source_text, normalized_source_text
		)
		select $1, $2, case when i % 10 > 0 then f.id end, 'key' || i, 'main', 'Text', 'text'
		from repository_source_files f, generate_series(1, $3::int) i where f.project_id = $2`,
		scope.OrganizationID, scope.ProjectID, strings)
	exec(`
		insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
		select organization_id, project_id, id, locale, 'Text', 'needs_review'
		from project_translation_keys, unnest(array['fr', 'de']) locale where project_id = $1`, scope.ProjectID)
	main := "main"
	for _, name := range []string{"feature", "other"} {
		_, err := CreateBranch(ctx, scope.Pool, CreateBranchInput{
			OrganizationID: scope.OrganizationID, ProjectID: scope.ProjectID, Name: name, BaseBranchName: &main,
		})
		require.NoError(t, err)
	}

	edits := []string{
		`update project_translation_keys set source_text = 'New', updated_at = now()`,
		`update project_translation_keys set source_text = 'Newer', updated_at = now()`,
		`update project_translation_keys set is_hidden = true, hidden_by_sync_at = now()`,
		`update project_translation_keys set is_hidden = true, hidden_by_sync_at = now() - interval '1 day'`,
		`update project_translation_keys set is_hidden = true`,
		`update project_translation_keys set branch_base_source_text = null`,
		`update project_translation_keys set tags = array['tag']`,
		`delete from project_translation_keys`,
	}
	translationEdits := []string{
		`update project_translations set text = 'Neu', updated_at = now()`,
		`update project_translations set status = 'approved', updated_at = now()`,
		`update project_translations set status = 'approved', source_outdated = true, updated_at = now()`,
		`update project_translations set branch_base_text = null, branch_base_status = null`,
		`delete from project_translations`,
	}
	random := rand.New(rand.NewPCG(1, 2))
	for _, branch := range []string{"main", "feature", "other"} {
		pick := func() []string {
			keys := make([]string, strings/20)
			for i := range keys {
				keys[i] = "key" + string(rune('0'+random.IntN(2))) + string(rune('0'+random.IntN(10))) + string(rune('0'+random.IntN(10)))
			}
			return keys
		}
		for _, edit := range edits {
			exec(edit+` where project_id = $1 and branch_name = $2 and key = any($3::text[])`, scope.ProjectID, branch, pick())
		}
		for _, edit := range translationEdits {
			exec(edit+` where target_locale = $4 and translation_key_id in (
				select id from project_translation_keys where project_id = $1 and branch_name = $2 and key = any($3::text[]))`,
				scope.ProjectID, branch, pick(), []string{"fr", "de"}[random.IntN(2)])
		}
		// Each branch adds strings of its own and one that every branch adds, twice.
		exec(`
			insert into project_translation_keys (organization_id, project_id, key, branch_name, source_text, normalized_source_text)
			select $1, $2, key, $3, 'Added on ' || $3, 'added' from unnest(array['added-' || $3, 'added', 'added']) key`,
			scope.OrganizationID, scope.ProjectID, branch)
	}

	return scope
}

// A merge loads only the strings whose digests can differ. It must find the same changes as
// comparing every string does, whatever happened on either branch.
func TestBranchComparisonFindsEveryChange(t *testing.T) {
	scope := seedChangedBranches(t)
	ctx := t.Context()
	for _, pair := range [][2]string{{"feature", "main"}, {"feature", "other"}} {
		source, target, err := mergePair(ctx, scope.Pool, scope.ProjectID, pair[0], &pair[1])
		require.NoError(t, err)
		from, err := loadKeySnapshots(ctx, scope.Pool, scope.ProjectID, source.Name)
		require.NoError(t, err)
		to, err := loadKeySnapshots(ctx, scope.Pool, scope.ProjectID, target.Name)
		require.NoError(t, err)
		want := diffAllKeySnapshots(from, to, mergeBaseSide(source, target), *source, nil)
		require.NotEmpty(t, want)
		kinds := map[string]int{}
		for _, change := range want {
			kinds[change.Kind]++
		}

		got, err := PreviewMerge(ctx, scope.Pool, scope.ProjectID, source.Name, &target.Name)
		require.NoError(t, err)
		// PostgreSQL promises no order, so two reads can differ in it.
		require.ElementsMatch(t, want, got, "%v", pair)

		comparison, err := compareBranches(ctx, scope.Pool, scope.ProjectID, source, target)
		require.NoError(t, err)
		loaded := 0
		inBatches := []MergeChange{}
		for batch := range comparison.batches(7, true) {
			sourceKeys, targetKeys, err := comparison.loadComparedKeys(ctx, scope.Pool, batch)
			require.NoError(t, err)
			loaded += len(sourceKeys)
			inBatches = append(inBatches, comparison.changes(sourceKeys, targetKeys, nil)...)
		}
		require.ElementsMatch(t, want, inBatches, "%v", pair)
		require.Less(t, loaded, len(from), "strings that cannot differ are not loaded")
		if pair[1] == "main" {
			for _, kind := range []string{"added", "changed", "conflicted", "removed"} {
				require.Positive(t, kinds[kind], kind)
			}
		}
	}
}

// The same for a sync, which must also leave nothing of what it writes besides the changes: the bases
// and the record of received strings.
func TestBranchSyncFindsEveryChange(t *testing.T) {
	scope := seedChangedBranches(t)
	ctx := t.Context()
	compare := func() (syncComparison, *branchRow, *branchRow) {
		t.Helper()
		main := "main"
		branch, parent, err := mergePair(ctx, scope.Pool, scope.ProjectID, "feature", &main)
		require.NoError(t, err)
		comparison, err := compareForSync(ctx, scope.Pool, scope.ProjectID, parent, branch)
		require.NoError(t, err)
		return comparison, parent, branch
	}
	comparison, parent, branch := compare()
	from, err := loadKeySnapshots(ctx, scope.Pool, scope.ProjectID, parent.Name)
	require.NoError(t, err)
	to, err := loadKeySnapshots(ctx, scope.Pool, scope.ProjectID, branch.Name)
	require.NoError(t, err)
	received, err := loadSyncedSettings(ctx, scope.Pool, `branch_id = $1`, branch.ID)
	require.NoError(t, err)
	require.NotEmpty(t, received)
	want := diffAllKeySnapshots(from, to, branchBaseOnTo, *branch, received)
	kinds := map[string]int{}
	for _, change := range want {
		kinds[change.Kind]++
	}
	for _, kind := range []string{"added", "changed", "conflicted"} {
		require.Positive(t, kinds[kind], kind)
	}

	loaded := 0
	inBatches := []MergeChange{}
	for batch := range comparison.batchesOf(7, comparison.needs) {
		parentKeys, err := comparison.loadParentKeys(ctx, scope.Pool, batch.from)
		require.NoError(t, err)
		branchKeys, err := loadUnchangedKeys(ctx, scope.Pool, comparison.to, batch.to)
		require.NoError(t, err)
		loaded += len(parentKeys)
		inBatches = append(inBatches, comparison.changes(parentKeys, branchKeys, received)...)
	}
	require.ElementsMatch(t, want, inBatches)
	require.Less(t, loaded, len(from), "strings that cannot differ are not loaded")

	_, err = SyncBranch(ctx, scope.Pool, SyncBranchInput{ProjectID: scope.ProjectID, Name: "feature", Strategy: "use_branch"})
	require.NoError(t, err)
	comparison, _, _ = compare()
	for batch := range comparison.batchesOf(branchApplyGroup, comparison.needs) {
		parentKeys, err := comparison.loadParentKeys(ctx, scope.Pool, batch.from)
		require.NoError(t, err)
		branchKeys, err := loadUnchangedKeys(ctx, scope.Pool, comparison.to, batch.to)
		require.NoError(t, err)
		// A translation the branch deleted before its bases were recorded stays deleted, and has no row
		// to hold a base.
		require.Len(t, branchKeys, len(parentKeys))
		for i, key := range branchKeys {
			require.Less(t, len(key.translations), len(parentKeys[i].translations), "a second sync has nothing to do")
		}
	}
}

func loadKeySnapshots(ctx context.Context, db DB, projectID, branchName string) ([]keySnapshot, error) {
	return queryKeySnapshots(ctx, db, `project_translation_keys k`, `where k.project_id = $1 and k.branch_name = $2`, projectID, branchName)
}

// diffAllKeySnapshots is diffKeySnapshots on all keys of both branches.
func diffAllKeySnapshots(fromKeys, toKeys []keySnapshot, baseSide branchBaseSide, branch branchRow, received map[string]*branchSettings) []MergeChange {
	baseKeys := fromKeys
	if baseSide == branchBaseOnTo {
		baseKeys = toKeys
	}
	recordedBase := slices.ContainsFunc(baseKeys, func(key keySnapshot) bool { return key.baseSourceText != nil })
	return diffKeySnapshots(fromKeys, toKeys, baseSide, branch, recordedBase, received)
}
