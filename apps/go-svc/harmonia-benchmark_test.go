package main

import (
	"fmt"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaservice"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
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
