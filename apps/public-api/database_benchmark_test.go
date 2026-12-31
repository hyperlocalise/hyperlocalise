package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// Each operation is one page of a project's strings, requested by every integration at the same
// time. Run it with a network delay in front of the database, as public-api has, because each
// round trip holds a connection for that long.
func BenchmarkDatabaseStringsAtOnce(b *testing.B) {
	testenv.QuietLogs(b)
	f := newDBFixture(b)
	f.actor.Permissions = append(f.actor.Permissions, "strings:read")
	f.exec(b, `INSERT INTO project_translation_keys
			(organization_id, project_id, key, source_text, normalized_source_text, position)
		SELECT $1, $2, 'key.' || n, 'String ' || n, 'string ' || n, n FROM generate_series(1, 10000) n`,
		f.actor.OrganizationID, f.project)
	f.exec(b, `ANALYZE project_translation_keys`)
	handler := newHandlerWithOutbound(authFunc(func(context.Context, string) (principal, error) { return f.actor, nil }), f.store, nil)
	for _, requests := range []int{4, 16, 32} {
		for _, connections := range []int32{4, 8, publicAPIMaxDBConns} {
			b.Run(fmt.Sprintf("requests=%d/connections=%d", requests, connections), func(b *testing.B) {
				f.store.pool, _ = testenv.PoolWithConnections(b, connections)
				for b.Loop() {
					answers := make([]*httptest.ResponseRecorder, requests)
					testenv.AtOnce(requests, func(i int) {
						r := httptest.NewRequest(http.MethodGet, "/v1/projects/"+f.project+"/strings", nil)
						r.Header.Set("X-Api-Key", "hl_test")
						answers[i] = serve(handler, r)
					})
					for _, answer := range answers {
						require.Equal(b, http.StatusOK, answer.Code, answer.Body.String())
					}
				}
			})
		}
	}
}
