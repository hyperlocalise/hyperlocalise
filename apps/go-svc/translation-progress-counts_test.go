package main

import (
	"context"
	"math/rand/v2"
	"net/http"
	"strconv"
	"sync"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/require"
)

var progressPaths = []string{
	"/locale-progress", "/locale-progress?branch=next",
	"/file-progress", "/file-progress?locale=pl-PL", "/file-progress?branch=next",
}

// progressSeed makes two branches of three files with plural forms and translations.
func progressSeed(t *testing.T) (*projectAPI, *testenv.Scope) {
	t.Helper()
	api, scope := projectTestAPI(t)
	// The tests store the counts themselves, so that they know what is stored.
	api.savingProgress.Store(true)
	_, err := scope.Pool.Exec(t.Context(), `update projects set target_locales = '["fr-FR","pl-PL","ar"]' where id = $1`, scope.ProjectID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
		with files as (
			insert into repository_source_files (organization_id, project_id, branch_name, source_path)
			select $1, $2, branch, 'file' || i || '.json' from unnest(array['main', 'next']) branch, generate_series(1, 3) i
			returning id, branch_name
		)
		insert into project_translation_keys (organization_id, project_id, repository_source_file_id, branch_name, key,
			source_text, normalized_source_text, plural_category, plural_target_only)
		select $1, $2, f.id, f.branch_name, 'k' || i, repeat('word ', i % 4), '',
			case i % 5 when 0 then 'few' when 1 then 'many' end, i % 5 = 0
		from files f, generate_series(1, 20) i
		union all
		select $1, $2, null, 'main', 'loose' || i, 'No file', '', null, false from generate_series(1, 5) i`,
		scope.OrganizationID, scope.ProjectID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
		insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
		select k.organization_id, k.project_id, k.id, locale, case when random() < 0.2 then ' ' else 'text' end,
			(array['draft', 'approved', 'rejected', 'needs_review'])[1 + floor(random() * 4)::int]::project_translation_status
		from project_translation_keys k, unnest(array['fr-FR', 'pl-PL', 'ar', 'de']) locale
		where k.project_id = $1 and random() < 0.7`, scope.ProjectID)
	require.NoError(t, err)
	return api, scope
}

func readProgressPaths(t *testing.T, api *projectAPI, scope *testenv.Scope) map[string]string {
	t.Helper()
	bodies := map[string]string{}
	for _, path := range progressPaths {
		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+path))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		bodies[path] = rec.Body.String()
	}
	return bodies
}

// requireExactProgress compares the answers with those counted from every translation.
func requireExactProgress(t *testing.T, api *projectAPI, scope *testenv.Scope, change string) {
	t.Helper()
	answered := readProgressPaths(t, api, scope)
	setRules := func(from, to int) {
		tag, err := scope.Pool.Exec(t.Context(), `
			update translation_progress_projects set rules_version = $3 where project_id = $1 and rules_version = $2`, scope.ProjectID, from, to)
		require.NoError(t, err)
		require.EqualValues(t, 1, tag.RowsAffected(), "the project's counts are stored")
	}
	setRules(progressRulesVersion, 0)
	counted := readProgressPaths(t, api, scope)
	setRules(0, progressRulesVersion)
	require.Equal(t, counted, answered, "after: %s", change)
}

// Every way to change a string or a translation must be marked, or its count stays wrong for good.
func TestStoredProgressStaysExact(t *testing.T) {
	api, scope := progressSeed(t)
	require.NoError(t, api.recountProgress(t.Context(), scope.OrganizationID, scope.ProjectID))
	marks := func() (n int) {
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from translation_progress_marks where project_id = $1`, scope.ProjectID).Scan(&n))
		return n
	}
	// The strings have no word count yet, so nothing may be stored from them.
	var stored int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from translation_progress_counts where project_id = $1`, scope.ProjectID).Scan(&stored))
	require.Zero(t, stored)

	recount := func() {
		_, err := api.fillNativeSourceWordCounts(t.Context(), scope.OrganizationID, scope.ProjectID, progressScope{all: true})
		require.NoError(t, err)
		require.NoError(t, api.recountProgress(t.Context(), scope.OrganizationID, scope.ProjectID))
		require.Zero(t, marks())
	}
	recount()
	requireExactProgress(t, api, scope, "the first count")

	key := `(select id from project_translation_keys where project_id = $1 order by random() limit 1)`
	translation := `(select id from project_translations where project_id = $1 order by random() limit 1)`
	file := `(select id from repository_source_files where project_id = $1 and branch_name = 'main' order by random() limit 1)`
	changes := []string{
		`update project_translations set status = 'approved' where id = ` + translation,
		`update project_translations set status = 'rejected' where id = ` + translation,
		`update project_translations set text = '' where id = ` + translation,
		`update project_translations set text = 'new', status = 'draft', updated_at = now() where id = ` + translation,
		`delete from project_translations where id = ` + translation,
		`insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status)
			select organization_id, project_id, id, 'ar', 'added', 'approved' from project_translation_keys where id = ` + key + `
			on conflict (translation_key_id, target_locale) do update set text = excluded.text, status = excluded.status`,
		`update project_translation_keys set source_text = 'a source text of seven whole words' where id = ` + key,
		`update project_translation_keys set source_text = ':::' where id = ` + key,
		`update project_translation_keys set is_hidden = not is_hidden where id = ` + key,
		`update project_translation_keys set plural_target_only = true, plural_category = 'many' where id = ` + key,
		`update project_translation_keys set repository_source_file_id = null where id = ` + key + ` and branch_name = 'main'`,
		`insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
			select organization_id, project_id, id, gen_random_uuid()::text, 'one more', '' from repository_source_files where id = ` + file,
		`delete from project_translation_keys where id = ` + key,
		`update project_translation_keys set branch_name = 'next' where repository_source_file_id = ` + file,
		`delete from repository_source_files where id = ` + file,
	}
	for round := range 3 {
		for _, change := range changes {
			_, err := scope.Pool.Exec(t.Context(), change, scope.ProjectID)
			require.NoError(t, err, change)
			requireExactProgress(t, api, scope, change)
			// Some changes are counted alone, and some together with the ones before.
			if rand.IntN(2) == 0 || round == 0 {
				recount()
				requireExactProgress(t, api, scope, "counting "+change)
			}
		}
	}

	recount()
	_, err := scope.Pool.Exec(t.Context(), `update project_translation_keys set position = 7, context = 'new', tags = '{a}' where project_id = $1`, scope.ProjectID)
	require.NoError(t, err)
	require.Zero(t, marks(), "an import that changes no text costs no count")
}

// A count must never delete the mark of a change it did not see.
func TestStoredProgressWhilePeopleSave(t *testing.T) {
	api, scope := progressSeed(t)
	_, err := api.fillNativeSourceWordCounts(t.Context(), scope.OrganizationID, scope.ProjectID, progressScope{all: true})
	require.NoError(t, err)

	saving, stop := context.WithCancel(t.Context())
	var counting, saves sync.WaitGroup
	for range 2 {
		counting.Go(func() {
			for saving.Err() == nil {
				if err := api.recountProgress(t.Context(), scope.OrganizationID, scope.ProjectID); err != nil && !isSerializationFailure(err) && !isUniqueViolation(err) {
					t.Errorf("recount: %v", err)
					return
				}
				if _, err := scope.Pool.Exec(t.Context(), `select compact_translation_progress_marks(2, 10)`); err != nil {
					t.Errorf("compact: %v", err)
					return
				}
			}
		})
	}
	for range 2 {
		saves.Go(func() {
			for range 150 {
				if _, err := scope.Pool.Exec(t.Context(), `
					update project_translations set status = (array['draft', 'approved', 'rejected'])[1 + floor(random() * 3)::int]::project_translation_status
					where id = (select id from project_translations where project_id = $1 order by random() limit 1)`, scope.ProjectID); err != nil {
					t.Errorf("save: %v", err)
				}
			}
		})
	}
	saves.Wait()
	stop()
	counting.Wait()

	require.NoError(t, api.recountProgress(t.Context(), scope.OrganizationID, scope.ProjectID))
	requireExactProgress(t, api, scope, "saves during counts")
}

// An edit that commits during a read clears the word count of its string. The words of that string
// must still be in the answer.
func TestProgressWhileSourceTextChanges(t *testing.T) {
	api, scope := progressSeed(t)
	_, err := api.fillNativeSourceWordCounts(t.Context(), scope.OrganizationID, scope.ProjectID, progressScope{all: true})
	require.NoError(t, err)
	require.NoError(t, api.recountProgress(t.Context(), scope.OrganizationID, scope.ProjectID))
	want := readProgressPaths(t, api, scope)

	editing, stop := context.WithCancel(t.Context())
	var edits sync.WaitGroup
	for range 2 {
		edits.Go(func() {
			for i := 0; editing.Err() == nil; i++ {
				// Every version of the text has as many words as before.
				if _, err := scope.Pool.Exec(t.Context(), `
					update project_translation_keys set source_text = regexp_replace(source_text, '^\w+', 'text' || $2)
					where id = (select id from project_translation_keys where project_id = $1 and source_text ~ '^\w' order by random() limit 1)`,
					scope.ProjectID, strconv.Itoa(i)); err != nil {
					t.Errorf("edit: %v", err)
					return
				}
			}
		})
	}
	defer edits.Wait()
	defer stop()
	for range 150 {
		require.Equal(t, want, readProgressPaths(t, api, scope))
	}
}

func TestCompactProgressMarks(t *testing.T) {
	api, scope := progressSeed(t)
	_, err := api.fillNativeSourceWordCounts(t.Context(), scope.OrganizationID, scope.ProjectID, progressScope{all: true})
	require.NoError(t, err)
	require.NoError(t, api.recountProgress(t.Context(), scope.OrganizationID, scope.ProjectID))
	for range 5 {
		_, err := scope.Pool.Exec(t.Context(), `update project_translations set text = text || 'x' where project_id = $1 and target_locale = 'ar'`, scope.ProjectID)
		require.NoError(t, err)
	}
	count := func() (marks, distinct int) {
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `
			select count(*), count(distinct (branch_name, file_id, target_locale)) from translation_progress_marks where project_id = $1`,
			scope.ProjectID).Scan(&marks, &distinct))
		return marks, distinct
	}
	_, distinct := count()
	// Another test may be compacting every project, and a project it holds is skipped.
	compactTo := func(want int) {
		t.Helper()
		require.Eventually(t, func() bool {
			_, err := scope.Pool.Exec(t.Context(), `select compact_translation_progress_marks(2, 100)`)
			require.NoError(t, err)
			marks, kept := count()
			return marks == want && kept == want
		}, 10*time.Second, 10*time.Millisecond)
	}
	compactTo(distinct)
	requireExactProgress(t, api, scope, "compacting")

	_, err = scope.Pool.Exec(t.Context(), `delete from projects where id = $1`, scope.ProjectID)
	require.NoError(t, err)
	compactTo(0)
}

func TestProgressScopeForLocales(t *testing.T) {
	first, second := pgtype.UUID{Bytes: [16]byte{1}, Valid: true}, pgtype.UUID{Bytes: [16]byte{2}, Valid: true}
	scope := progressScope{
		fileIDs: []pgtype.UUID{first}, withoutFile: true,
		localeFileIDs: []pgtype.UUID{first, first, second}, locales: []string{"fr-FR", "ar", "fr-FR"},
	}
	french := scope.forLocales([]string{"fr-FR", "pl-PL"})
	require.Equal(t, []pgtype.UUID{first, second}, french.localeFileIDs)
	require.Equal(t, []string{"fr-FR", "fr-FR"}, french.locales)
	require.Equal(t, scope.fileIDs, french.fileIDs, "a file whose source changed is counted for every locale")
	require.True(t, french.withoutFile)
	require.Equal(t, []string{"fr-FR", "ar", "fr-FR"}, scope.locales, "the scope itself stays whole")

	require.True(t, progressScope{localeFileIDs: []pgtype.UUID{first}, locales: []string{"ar"}}.forLocales([]string{}).empty())
	require.True(t, progressScope{all: true}.forLocales([]string{"ar"}).all)
}

// A read that does not show a changed language still answers from the stored counts, and still has
// that language counted afterwards.
func TestProgressOfUnchangedLocale(t *testing.T) {
	api, scope := progressSeed(t)
	_, err := api.fillNativeSourceWordCounts(t.Context(), scope.OrganizationID, scope.ProjectID, progressScope{all: true})
	require.NoError(t, err)
	require.NoError(t, api.recountProgress(t.Context(), scope.OrganizationID, scope.ProjectID))
	polish := func() string {
		rec := projectRequest(api, scope, scope.OrgPath("/projects/"+scope.ProjectID+"/file-progress?locale=pl-PL"))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		return rec.Body.String()
	}
	before := polish()

	_, err = scope.Pool.Exec(t.Context(), `
		update project_translations set text = 'changed', status = 'approved' where project_id = $1 and target_locale in ('ar', 'de')`, scope.ProjectID)
	require.NoError(t, err)
	requireExactProgress(t, api, scope, "a change in other languages")

	api.savingProgress.Store(false)
	require.Equal(t, before, polish())
	require.True(t, backgroundWork.Wait(t.Context()))
	api.savingProgress.Store(true)
	var marks int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from translation_progress_marks where project_id = $1`, scope.ProjectID).Scan(&marks))
	require.Zero(t, marks, "the changed languages are counted in the background")
	requireExactProgress(t, api, scope, "counting the other languages")
}
