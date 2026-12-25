package harmoniaservice

import (
	"context"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

// One watcher follows every list, so no two of them may share a key.
func TestListKey(t *testing.T) {
	for kind, want := range map[harmoniav1.ScopeKind]string{
		harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_PROJECTS:   "projects/org",
		harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_FILES:        "files/p1",
		harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_TASKS:      "tasks/org",
		harmoniav1.ScopeKind_SCOPE_KIND_PERSON_TASKS:         "person-tasks/org/ada",
		harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_GUIDELINES: "guidelines/org",
	} {
		scope := &harmoniav1.Scope{OrganizationId: "org", ProjectId: "p1", UserId: "ada", Kind: kind}
		require.Equal(t, want, listKey(scope))
		require.Equal(t, want, NewListWatcher(nil).key(scope))
	}
	require.Equal(t, "p1", NewStatusWatcher(nil).key(&harmoniav1.Scope{ProjectId: "p1"}))
}

// Hundreds of pages can follow one list, so what they are told comes from the watcher's reading.
func TestListStoreAnswersFromTheWatcher(t *testing.T) {
	mark := statusKey{kindList, projectsList}
	lists := &fakeStatuses{marks: map[statusKey]string{mark: "1"}}
	w := newStatusWatcher(lists.read, 5*time.Millisecond)
	w.key = listKey
	go w.Run(t.Context())
	store := ListStore{Watcher: w}
	scope := &harmoniav1.Scope{OrganizationId: "org", Kind: harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_PROJECTS}
	snapshot := func() (mark string, err error) {
		_, err = store.Snapshot(t.Context(), scope, 1, func(page []*harmoniav1.Record) error {
			mark = page[0].GetListStatus().GetMark()
			return nil
		})
		return mark, err
	}
	_, err := snapshot()
	require.ErrorIs(t, err, harmoniafeed.ErrClosed, "nobody follows the list")

	ctx, leave := context.WithCancel(t.Context())
	defer leave()
	sub, err := w.Watch(ctx, scope)
	require.NoError(t, err)
	nextStatuses(t, sub)
	got, err := snapshot()
	require.NoError(t, err)
	require.Equal(t, "1", got)

	lists.set(map[statusKey]string{mark: "2"}, nil)
	changes, err := store.Changes(t.Context(), scope, nextStatuses(t, sub).Changes)
	require.NoError(t, err)
	require.Equal(t, "projects", changes[0].GetUpsert().GetListStatus().GetId())
	require.Equal(t, "2", changes[0].GetUpsert().GetListStatus().GetMark())
}
