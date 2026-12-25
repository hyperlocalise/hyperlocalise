package harmoniaservice

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/proto"
)

// The watcher finds a list by its key, so no two of them may share one.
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
		require.Contains(t, listMarksSQL, strings.Split(want, "/")[0], "a query of its own")
	}
	require.Equal(t, "p1", NewStatusWatcher(nil).key(&harmoniav1.Scope{ProjectId: "p1"}))
}

// Whatever changed in the strings, a page only learns that the progress is another one.
func TestProgressStoreSaysOnlyThatItMoved(t *testing.T) {
	changes, err := ProgressStore{}.Changes(t.Context(), nil, []harmoniafeed.Change{
		{Seq: 7, Kind: harmoniafeed.KindTranslation, EntityID: "t1"}, {Seq: 9, Kind: harmoniafeed.KindTranslationKey, EntityID: "k1", Deleted: true},
	})
	require.NoError(t, err)
	require.Len(t, changes, 1)
	require.True(t, proto.Equal(&harmoniav1.ListStatus{Id: "progress", Mark: "9"}, changes[0].GetUpsert().GetListStatus()))
	changes, err = ProgressStore{}.Changes(t.Context(), nil, nil)
	require.NoError(t, err)
	require.Empty(t, changes)
}

// Hundreds of pages can follow one list, so what they are told comes from the watcher's reading.
func TestListStoreAnswersFromTheWatcher(t *testing.T) {
	mark := statusKey{kindList, projectsList}
	lists := &fakeStatuses{marks: map[statusKey]string{mark: "1"}}
	w := newListWatcher(func(ctx context.Context, _ string, keys []string) (statusReading, error) {
		return lists.read(ctx, keys)
	}, listTiming{poll: 5 * time.Millisecond, group: time.Second, search: time.Second, alone: time.Second, retry: time.Second})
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
