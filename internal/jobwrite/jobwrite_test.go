package jobwrite

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestChangeTypes(t *testing.T) {
	owner, title := "user-1", "Title"
	due := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	before := Row{Status: "queued"}
	after := Row{Status: "running", OwnerUserID: &owner, DueAt: &due, Title: &title}
	require.Equal(t, []string{EventStatusChanged, EventAssigneeChanged, EventDueDateChanged, EventDetailsChanged}, ChangeTypes(before, after))
	sameDue := due.In(time.FixedZone("x", 3600))
	require.Empty(t, ChangeTypes(after, Row{Status: "running", OwnerUserID: &owner, DueAt: &sameDue, Title: &title}))
}
