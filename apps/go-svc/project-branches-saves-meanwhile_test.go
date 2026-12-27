package main

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// meanwhile is a project with a branch "feature" that changed the French of "changed" and has
// "same" as main has it. Tests write to it in the middle of a merge or a sync.
type meanwhile struct {
	t     *testing.T
	scope *testenv.Scope
}

func newMeanwhile(t *testing.T) meanwhile {
	t.Helper()
	testenv.Require(t)
	m := meanwhile{t: t, scope: testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})}
	m.exec(`
		insert into repository_source_files (organization_id, project_id, source_path, branch_name)
		values ($1, $2, 'lang/en.json', 'main')`, m.scope.OrganizationID, m.scope.ProjectID)
	m.add("main", "changed")
	m.add("main", "same")
	main := "main"
	_, err := nativeproject.CreateBranch(t.Context(), m.scope.Pool, nativeproject.CreateBranchInput{
		OrganizationID: m.scope.OrganizationID, ProjectID: m.scope.ProjectID, Name: "feature", BaseBranchName: &main,
	})
	require.NoError(t, err)
	return m
}

func (m meanwhile) exec(sql string, args ...any) {
	m.t.Helper()
	// Hooks run inside the merge's own statement, so this uses another connection and no deadline of it.
	_, err := m.scope.Pool.Exec(context.Background(), sql, args...)
	require.NoError(m.t, err)
}

// add makes a string with a French translation.
func (m meanwhile) add(branch, key string) {
	m.t.Helper()
	m.exec(`
		with added as (
			insert into project_translation_keys (
				organization_id, project_id, repository_source_file_id, key, branch_name, source_text, normalized_source_text
			)
			select organization_id, project_id, id, $3, branch_name, 'Text', 'text'
			from repository_source_files where project_id = $1 and branch_name = $2
			returning id, organization_id, project_id
		)
		insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
		select organization_id, project_id, id, 'fr', 'Ancien', 'needs_review' from added`,
		m.scope.ProjectID, branch, key)
}

// save writes a string's French as every editor write does: with the string locked.
func (m meanwhile) save(branch, key, text string) {
	m.t.Helper()
	m.exec(`
		with locked as (
			select id from project_translation_keys
			where project_id = $1 and branch_name = $2 and key = $3
			for no key update
		)
		update project_translations t set text = $4, updated_at = now()
		from locked where t.translation_key_id = locked.id and t.target_locale = 'fr'`,
		m.scope.ProjectID, branch, key, text)
}

func (m meanwhile) french(branch, key string) string {
	m.t.Helper()
	var text string
	require.NoError(m.t, m.scope.Pool.QueryRow(m.t.Context(), `
		select t.text from project_translations t
		join project_translation_keys k on k.id = t.translation_key_id
		where k.project_id = $1 and k.branch_name = $2 and k.key = $3 and t.target_locale = 'fr'`,
		m.scope.ProjectID, branch, key).Scan(&text))
	return text
}

func (m meanwhile) merge(pool nativeproject.Pool, strategy string) error {
	_, _, err := nativeproject.MergeBranch(m.t.Context(), pool, nativeproject.MergeBranchInput{
		ProjectID: m.scope.ProjectID, SourceName: "feature", Strategy: strategy, ActorUserID: m.scope.UserID,
	})
	return err
}

// The branches have been compared when a merge or sync sends its first "begin".
const afterComparing = "begin"

func TestBranchMergeKeepsWhatIsSavedMeanwhile(t *testing.T) {
	t.Run("on the target, in a string the branch changed", func(t *testing.T) {
		m := newMeanwhile(t)
		m.save("feature", "changed", "Branche")
		pool := testenv.PoolWithHook(t, afterComparing, 1, func(*pgx.Conn) { m.save("main", "changed", "Principal") })
		require.NoError(t, m.merge(pool, "use_base"))
		require.Equal(t, "Principal", m.french("main", "changed"))
	})

	t.Run("on the branch, in a string that was the same", func(t *testing.T) {
		m := newMeanwhile(t)
		pool := testenv.PoolWithHook(t, afterComparing, 1, func(*pgx.Conn) { m.save("feature", "same", "Branche") })
		require.NoError(t, m.merge(pool, "use_base"))
		require.Equal(t, "Branche", m.french("main", "same"))
	})

	t.Run("on the branch, after its other strings were written", func(t *testing.T) {
		m := newMeanwhile(t)
		m.save("feature", "changed", "Branche")
		pool := testenv.PoolWithHook(t, "from repository_source_files\n\t\t\twhere project_id = $1 and branch_name = $2\n\t\t\torder by id\n\t\t\tfor update", 1,
			func(*pgx.Conn) { m.save("feature", "changed", "Branche encore") })
		require.NoError(t, m.merge(pool, "use_base"))
		require.Equal(t, "Branche encore", m.french("main", "changed"))
	})

	t.Run("a string added to the branch", func(t *testing.T) {
		m := newMeanwhile(t)
		pool := testenv.PoolWithHook(t, afterComparing, 1, func(*pgx.Conn) { m.add("feature", "new") })
		require.NoError(t, m.merge(pool, "use_base"))
		require.Equal(t, "Ancien", m.french("main", "new"))
	})

	t.Run("a string both branches add", func(t *testing.T) {
		m := newMeanwhile(t)
		m.add("feature", "new")
		m.save("feature", "new", "Branche")
		pool := testenv.PoolWithHook(t, "insert into project_translation_keys", 1, func(*pgx.Conn) {
			m.add("main", "new")
			m.save("main", "new", "Principal")
		})
		require.NoError(t, m.merge(pool, "use_base"))
		require.Equal(t, "Principal", m.french("main", "new"))
	})
}

func TestBranchSyncKeepsWhatIsSavedMeanwhile(t *testing.T) {
	m := newMeanwhile(t)
	m.save("main", "changed", "Principal")
	pool := testenv.PoolWithHook(t, afterComparing, 1, func(*pgx.Conn) { m.save("feature", "changed", "Branche") })
	_, err := nativeproject.SyncBranch(t.Context(), pool, nativeproject.SyncBranchInput{ProjectID: m.scope.ProjectID, Name: "feature", Strategy: "use_base"})
	require.NoError(t, err)
	require.Equal(t, "Branche", m.french("feature", "changed"))
}

// A save on the parent does not hold up a sync, and is not lost: the next sync brings it if this one
// does not.
func TestBranchSyncBringsWhatIsSavedOnTheParentMeanwhile(t *testing.T) {
	m := newMeanwhile(t)
	m.save("main", "changed", "Principal")
	pool := testenv.PoolWithHook(t, afterComparing, 1, func(*pgx.Conn) {
		m.save("main", "changed", "Principal encore")
		m.save("main", "same", "Principal")
		m.add("main", "new")
	})
	for range 2 {
		_, err := nativeproject.SyncBranch(t.Context(), pool, nativeproject.SyncBranchInput{ProjectID: m.scope.ProjectID, Name: "feature", Strategy: "use_base"})
		require.NoError(t, err)
	}
	require.Equal(t, "Principal encore", m.french("feature", "changed"))
	require.Equal(t, "Principal", m.french("feature", "same"))
	require.Equal(t, "Ancien", m.french("feature", "new"))
}

// A string in no file can be on a branch twice, so nothing in the database stops two syncs from both
// adding it.
func TestBranchSyncsAtTheSameTimeAddAStringOnce(t *testing.T) {
	m := newMeanwhile(t)
	m.exec(`
		insert into project_translation_keys (organization_id, project_id, key, branch_name, source_text, normalized_source_text)
		values ($1, $2, 'loose', 'main', 'Text', 'text')`, m.scope.OrganizationID, m.scope.ProjectID)
	input := nativeproject.SyncBranchInput{ProjectID: m.scope.ProjectID, Name: "feature", Strategy: "use_base"}
	// The second sync runs into what the first one has written and not committed, and waits for it.
	second := make(chan error, 1)
	pool := testenv.PoolWithHook(t, "set last_synced_at", 1, func(*pgx.Conn) {
		go func() {
			_, err := nativeproject.SyncBranch(context.Background(), m.scope.Pool, input)
			second <- err
		}()
		require.Eventually(t, func() bool {
			var waiting bool
			err := m.scope.Pool.QueryRow(context.Background(), `
				select exists (
					select 1 from pg_stat_activity
					where datname = current_database() and wait_event_type = 'Lock' and query like '%project_branch_synced_keys%'
				)`).Scan(&waiting)
			return err == nil && waiting
		}, 10*time.Second, 10*time.Millisecond)
	})
	_, err := nativeproject.SyncBranch(t.Context(), pool, input)
	require.NoError(t, err)
	require.NoError(t, <-second)
	var added int
	require.NoError(t, m.scope.Pool.QueryRow(t.Context(), `
		select count(*) from project_translation_keys where project_id = $1 and branch_name = 'feature' and key = 'loose'`,
		m.scope.ProjectID).Scan(&added))
	require.Equal(t, 1, added)
}

// A sync can run for minutes, and the branch can be merged before it ends.
func TestBranchSyncStopsWhenTheBranchIsMergedMeanwhile(t *testing.T) {
	m := newMeanwhile(t)
	pool := testenv.PoolWithHook(t, afterComparing, 1, func(*pgx.Conn) { require.NoError(t, m.merge(m.scope.Pool, "use_base")) })
	_, err := nativeproject.SyncBranch(t.Context(), pool, nativeproject.SyncBranchInput{
		ProjectID: m.scope.ProjectID, Name: "feature", Strategy: "use_base",
	})
	code, _ := nativeproject.AsError(err)
	require.Equal(t, "branch_not_found", code, "%v", err)
}

// beforeBeginPool calls before each time a transaction begins.
type beforeBeginPool struct {
	nativeproject.Pool
	before func()
}

func (p beforeBeginPool) Begin(ctx context.Context) (pgx.Tx, error) {
	p.before()
	return p.Pool.Begin(ctx)
}

func TestBranchMergeAndSyncStopWhenStringsKeepChanging(t *testing.T) {
	m := newMeanwhile(t)
	m.save("feature", "changed", "Branche")
	tries := 0
	branchChanges := beforeBeginPool{Pool: m.scope.Pool, before: func() {
		tries++
		m.save("feature", "same", "Essai "+string(rune('0'+tries)))
	}}
	err := m.merge(branchChanges, "use_branch")
	code, _ := nativeproject.AsError(err)
	require.Equal(t, "branch_busy", code, "%v", err)
	require.Equal(t, 3, tries)
	require.Equal(t, "Ancien", m.french("main", "changed"), "nothing is merged")
	require.Equal(t, "Branche", m.french("feature", "changed"), "the branch is still there")
	var failure *projectError
	require.ErrorAs(t, branchFailure(err), &failure)
	require.Equal(t, http.StatusConflict, failure.status)

	m.save("main", "same", "Principal")
	syncTries := 0
	branchChanges.before = func() {
		syncTries++
		m.save("feature", "same", "Encore "+string(rune('0'+syncTries)))
	}
	_, err = nativeproject.SyncBranch(t.Context(), branchChanges, nativeproject.SyncBranchInput{ProjectID: m.scope.ProjectID, Name: "feature", Strategy: "use_branch"})
	code, _ = nativeproject.AsError(err)
	require.Equal(t, "branch_busy", code, "%v", err)
	require.Equal(t, "Encore 3", m.french("feature", "same"))
}
