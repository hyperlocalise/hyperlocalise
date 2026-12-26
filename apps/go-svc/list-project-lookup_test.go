package main

import (
	"errors"
	"net/http/httptest"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// A list for a project is empty when the actor cannot see the project, and an error when looking
// the project up failed.
func TestListsForAProjectDoNotHideAFailedLookup(t *testing.T) {
	broken := errors.New("connection lost")
	r := httptest.NewRequest("GET", "/?projectId=proj_1", nil)

	t.Run("translation memories", func(t *testing.T) {
		list := func(err error) (any, error) {
			api := &memoryAPI{pool: &scriptPool{steps: []dbStep{{op: opQueryRow, err: err}}}}
			body, _, listErr := api.listMemories(r, memoryActor{role: "admin"})
			return body, listErr
		}
		body, err := list(pgx.ErrNoRows)
		require.NoError(t, err)
		require.Equal(t, map[string]any{"memories": []memoryRecord{}, "total": 0, "sourceTotals": memorySourceCounts{}}, body)
		_, err = list(broken)
		require.ErrorIs(t, err, broken)
	})

	t.Run("spellcheck dictionaries", func(t *testing.T) {
		list := func(err error) (any, error) {
			api := &dictionaryAPI{pool: &scriptPool{steps: []dbStep{{op: opQueryRow, err: err}}}}
			body, _, listErr := api.listDictionaries(r, dictionaryActor{role: "admin"})
			return body, listErr
		}
		body, err := list(pgx.ErrNoRows)
		require.NoError(t, err)
		require.Equal(t, map[string]any{"dictionaries": []dictionaryRecord{}}, body)
		_, err = list(broken)
		require.ErrorIs(t, err, broken)
	})
}
