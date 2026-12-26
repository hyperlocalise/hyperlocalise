package syncwake

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNamesAreListedOnce(t *testing.T) {
	ctx, changes := Collect(t.Context())
	Note(ctx, "project")
	Note(ctx, "glossary:g")
	Note(ctx, "project")
	Note(ctx, "")
	require.Equal(t, []string{"project", "glossary:g"}, changes.Names("other"))
}

func TestTheRequestsProjectNeedsATaggedWrite(t *testing.T) {
	ctx, changes := Collect(t.Context())
	require.Empty(t, changes.Names("project"))
	NoteTagged(ctx)
	require.Equal(t, []string{"project"}, changes.Names("project"))
	require.Empty(t, changes.Names(""))
	Note(ctx, "project")
	require.Equal(t, []string{"project"}, changes.Names("project"))
}

func TestNotingWithoutCollectDoesNothing(t *testing.T) {
	require.NotPanics(t, func() {
		Note(t.Context(), "project")
		NoteTagged(t.Context())
	})
}
