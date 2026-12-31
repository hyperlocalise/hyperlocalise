package main

import (
	"fmt"
	"slices"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaservice"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/proto"
)

// Each operation is one file read by every person who joins it at the same time, as after a deploy.
// Run it with a network delay in front of the database, as Harmonia has, because a snapshot holds
// its connection for all of its round trips.
func BenchmarkDatabaseHarmoniaJoinAtOnce(b *testing.B) {
	testenv.QuietLogs(b)
	_, scope := editorCatTestAPI(b, "admin")
	seedLargeProject(b, scope, 10_000)
	file := &harmoniav1.Scope{OrganizationId: scope.OrganizationID, ProjectId: scope.ProjectID, Locale: "fr"}
	require.NoError(b, scope.Pool.QueryRow(b.Context(), `
		select f.id::text, k.branch_name from repository_source_files f
		join project_translation_keys k on k.repository_source_file_id = f.id
		where f.project_id = $1 and f.source_path = 'files/0.json' limit 1`, scope.ProjectID).Scan(&file.FileId, &file.Branch))
	for _, people := range []int{4, 16, 32} {
		// Harmonia loads files on half of its connections: 5 when it had 10, and 8 with 16.
		for _, loads := range []int32{5, 8} {
			b.Run(fmt.Sprintf("people=%d/loads=%d", people, loads), func(b *testing.B) {
				pool, _ := testenv.PoolWithConnections(b, loads)
				store := harmoniaservice.Store{Pool: pool}
				for b.Loop() {
					errs := make([]error, people)
					records := make([]int, people)
					testenv.AtOnce(people, func(person int) {
						_, errs[person] = store.Snapshot(b.Context(), file, 500, func(page []*harmoniav1.Record) error {
							records[person] += len(page)
							return nil
						})
					})
					for person, err := range errs {
						require.NoError(b, err)
						require.Greater(b, records[person], stringsPerFile, "strings and translations")
					}
				}
			})
		}
	}
}

// Each operation opens 1,000 loaded strings of a file with 200,000, or follows a busy moment in it,
// with the strings in scopes of some size. "whole" does it for the file as one scope.
func BenchmarkDatabaseHarmoniaFileStrings(b *testing.B) {
	testenv.QuietLogs(b)
	const fileStrings, loadedStrings, changedStrings = 200_000, 1_000, 500
	_, scope := editorCatTestAPI(b, "admin")
	seedLargeProjectFiles(b, scope, fileStrings, fileStrings)
	file := &harmoniav1.Scope{OrganizationId: scope.OrganizationID, ProjectId: scope.ProjectID, Locale: "fr"}
	var loaded []string
	require.NoError(b, scope.Pool.QueryRow(b.Context(), `
		select repository_source_file_id::text, branch_name, array_agg(id::text order by position)
		from project_translation_keys where project_id = $1 and position < $2 group by 1, 2`,
		scope.ProjectID, loadedStrings).Scan(&file.FileId, &file.Branch, &loaded))
	var changes []harmoniafeed.Change
	rows, err := scope.Pool.Query(b.Context(), `
		select t.id::text, t.translation_key_id::text, t.version from project_translations t
		join project_translation_keys k on k.id = t.translation_key_id
		where k.project_id = $1 and t.target_locale = 'fr' and k.position % $2 = 0`,
		scope.ProjectID, fileStrings/changedStrings)
	require.NoError(b, err)
	change := harmoniafeed.Change{Kind: harmoniafeed.KindTranslation, Locale: "fr"}
	_, err = pgx.ForEachRow(rows, []any{&change.EntityID, &change.KeyID, &change.Version}, func() error {
		changes = append(changes, change)
		return nil
	})
	require.NoError(b, err)

	pool, statements := testenv.PoolWithConnections(b, 8)
	store := harmoniaservice.Store{Pool: pool}
	activity := harmoniaservice.FileActivityStore{Pool: pool}
	open := func(b *testing.B, read func(emit func([]*harmoniav1.Record) error)) {
		records := 0
		var count testenv.StatementCount
		for b.Loop() {
			records = 0
			count = statements.During(func() {
				read(func(page []*harmoniav1.Record) error { records += len(page); return nil })
			})
		}
		b.ReportMetric(float64(records), "records/op")
		b.ReportMetric(float64(count.RoundTrips), "round-trips/op")
	}
	snapshot := func(b *testing.B, store harmoniagateway.Store, scope *harmoniav1.Scope, emit func([]*harmoniav1.Record) error) {
		_, err := store.Snapshot(b.Context(), scope, 500, emit)
		require.NoError(b, err)
	}
	for _, size := range []int{50, 100, 250, 500} {
		var scopes []*harmoniav1.Scope
		for ids := range slices.Chunk(loaded, size) {
			part := proto.CloneOf(file)
			part.Kind, part.KeyIds = harmoniav1.ScopeKind_SCOPE_KIND_FILE_STRINGS, slices.Sorted(slices.Values(ids))
			scopes = append(scopes, part)
		}
		b.Run(fmt.Sprintf("open/strings=%d", size), func(b *testing.B) {
			open(b, func(emit func([]*harmoniav1.Record) error) {
				for _, part := range scopes {
					snapshot(b, store, part, emit)
				}
			})
		})
	}
	b.Run("open/activity", func(b *testing.B) {
		open(b, func(emit func([]*harmoniav1.Record) error) { snapshot(b, activity, file, emit) })
	})
	b.Run("open/whole", func(b *testing.B) {
		open(b, func(emit func([]*harmoniav1.Record) error) { snapshot(b, store, file, emit) })
	})
	for name, reader := range map[string]harmoniagateway.Store{"activity": activity, "whole": store} {
		b.Run("changes/"+name, func(b *testing.B) {
			for b.Loop() {
				_, err := reader.Changes(b.Context(), file, changes)
				require.NoError(b, err)
			}
		})
	}
}
