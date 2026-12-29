package interchangeruns

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

type recordingQueue struct {
	bodies []string
	err    error
}

func (q *recordingQueue) Send(_ context.Context, _ string, bodies []string) error {
	if q.err == nil {
		q.bodies = append(q.bodies, bodies...)
	}
	return q.err
}

// sent counts the messages about a run. Other tests' runs may be swept too.
func (q *recordingQueue) sent(t *testing.T, id string) (versions []int) {
	t.Helper()
	for _, body := range q.bodies {
		var message struct {
			SchemaVersion    int
			RunID, AttemptID string
		}
		require.NoError(t, json.Unmarshal([]byte(body), &message))
		if message.RunID == id || message.AttemptID == id {
			versions = append(versions, message.SchemaVersion)
		}
	}
	return versions
}

type fixture struct {
	*testing.T
	scope                *testenv.Scope
	glossaryID, memoryID string
	queues               Queues
	glossaries, memories *recordingQueue
}

func newFixture(t *testing.T) fixture {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	f := fixture{T: t, scope: scope, glossaries: &recordingQueue{}, memories: &recordingQueue{}}
	f.glossaryID, f.memoryID = scope.MustGlossary(t, "", "Terms", "en"), scope.MustMemory(t, "", "TM")
	f.queues = Queues{Glossary: f.glossaries, Memory: f.memories}
	return f
}

func (f fixture) run(kind Kind, status, options, set string) (id string) {
	f.Helper()
	parent, parentID := "glossary_id", f.glossaryID
	if kind == Memory {
		parent, parentID = "memory_id", f.memoryID
	}
	require.NoError(f, f.scope.Pool.QueryRow(f.Context(), `
		insert into `+tables[kind].name+` (organization_id, `+parent+`, operation, format, mode, status, options)
		values ($1, $2, 'export', 'csv', 'export', $3, $4) returning id::text`,
		f.scope.OrganizationID, parentID, status, options).Scan(&id))
	_, err := f.scope.Pool.Exec(f.Context(), `update `+tables[kind].name+` set `+set+` where id=$1`, id)
	require.NoError(f, err)
	return id
}

func (f fixture) state(kind Kind, id string) (status string, message *string, waits bool) {
	f.Helper()
	require.NoError(f, f.scope.Pool.QueryRow(f.Context(), `select status, `+tables[kind].message+`, coalesce(send_after > now(), false)
		from `+tables[kind].name+` where id=$1`, id).Scan(&status, &message, &waits))
	return status, message, waits
}

func TestSweep(t *testing.T) {
	for _, kind := range []Kind{Glossary, Memory} {
		t.Run(string(kind), func(t *testing.T) {
			f := newFixture(t)
			queue := map[Kind]*recordingQueue{Glossary: f.glossaries, Memory: f.memories}[kind]
			lost := f.run(kind, "queued", `{}`, `queued_at=now(), send_after=now() - interval '1 second'`)
			dead := f.run(kind, "running", `{}`, `attempts=1, send_after=now() - interval '1 second'`)
			fresh := f.run(kind, "queued", `{}`, SetQueued)
			working := f.run(kind, "queued", `{}`, SetClaimed)
			before := f.run(kind, "queued", `{}`, `attempts=0`)
			old := f.run(kind, "queued", `{}`, `queued_at=now() - interval '25 hours', send_after=now()`)
			hopeless := f.run(kind, "running", `{}`, `attempts=5, send_after=now(), `+tables[kind].message+`='Bad row 7'`)

			_, err := f.queues.Sweep(t.Context(), f.scope.Pool)
			require.NoError(t, err)
			require.Equal(t, []int{1}, queue.sent(t, lost))
			require.Equal(t, []int{1}, queue.sent(t, dead))
			for _, id := range []string{fresh, working, before, old, hopeless} {
				require.Empty(t, queue.sent(t, id))
			}
			for id, want := range map[string]string{
				lost: "queued", dead: "running", fresh: "queued", working: "running", before: "queued", old: "failed", hopeless: "failed",
			} {
				status, _, waits := f.state(kind, id)
				require.Equal(t, want, status)
				require.Equal(t, want != "failed" && id != before, waits)
			}
			_, message, _ := f.state(kind, old)
			require.Equal(t, lostMessage, *message)
			_, message, _ = f.state(kind, hopeless)
			require.Equal(t, "Bad row 7", *message)

			// It waits before it sends the same run again.
			_, err = f.queues.Sweep(t.Context(), f.scope.Pool)
			require.NoError(t, err)
			require.Len(t, queue.sent(t, lost), 1)
		})
	}
}

func TestSweepAsksLessOftenForARunInABusyQueue(t *testing.T) {
	f := newFixture(t)
	for waited, want := range map[string]string{"1 minute": "00:10:00", "40 minutes": "00:40:00", "5 hours": "01:00:00"} {
		id := f.run(Memory, "queued", `{}`, `queued_at=now() - interval '`+waited+`', send_after=now()`)
		_, err := f.queues.Sweep(t.Context(), f.scope.Pool)
		require.NoError(t, err)
		require.Len(t, f.memories.sent(t, id), 1)
		var status, next string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
			select status, date_trunc('minute', send_after - queued_at - $2::interval + interval '30 seconds')::text
			from memory_import_attempts where id=$1`, id, waited).Scan(&status, &next))
		require.Equal(t, []string{"queued", want}, []string{status, next}, waited)
	}
}

func TestSweepSendsASelectionWithItsVersion(t *testing.T) {
	f := newFixture(t)
	id := f.run(Memory, "queued", `{"entryIds":["a"]}`, `queued_at=now(), send_after=now()`)
	_, err := f.queues.Sweep(t.Context(), f.scope.Pool)
	require.NoError(t, err)
	require.Equal(t, []int{2}, f.memories.sent(t, id))
}

func TestSweepLeavesKindsWithoutAQueue(t *testing.T) {
	f := newFixture(t)
	id := f.run(Memory, "queued", `{}`, `queued_at=now() - interval '3 hours', send_after=now()`)
	_, err := Queues{Glossary: f.glossaries}.Sweep(t.Context(), f.scope.Pool)
	require.NoError(t, err)
	status, _, _ := f.state(Memory, id)
	require.Equal(t, "queued", status)
}

func TestSweepReportsAQueueThatIsDown(t *testing.T) {
	f := newFixture(t)
	f.run(Memory, "queued", `{}`, `queued_at=now(), send_after=now()`)
	other := f.run(Glossary, "queued", `{}`, `queued_at=now(), send_after=now()`)
	f.memories.err = errors.New("down")
	_, err := f.queues.Sweep(t.Context(), f.scope.Pool)
	require.ErrorContains(t, err, "down")
	require.Len(t, f.glossaries.sent(t, other), 1)

	// Nor does the first kind stop the second.
	f.memories.err, f.glossaries.err = nil, errors.New("down")
	f.run(Glossary, "queued", `{}`, `queued_at=now(), send_after=now()`)
	waiting := f.run(Memory, "queued", `{}`, `queued_at=now(), send_after=now()`)
	_, err = f.queues.Sweep(t.Context(), f.scope.Pool)
	require.ErrorContains(t, err, "down")
	require.Len(t, f.memories.sent(t, waiting), 1)
}

func TestFail(t *testing.T) {
	f := newFixture(t)
	id := f.run(Glossary, "queued", `{}`, SetQueued)
	require.NoError(t, Fail(t.Context(), f.scope.Pool, Glossary, id, "code", "Message", "upload_pending"))
	status, _, _ := f.state(Glossary, id)
	require.Equal(t, "queued", status)
	require.NoError(t, Fail(t.Context(), f.scope.Pool, Glossary, id, "code", "Message", "queued"))
	status, message, _ := f.state(Glossary, id)
	require.Equal(t, "failed", status)
	require.Equal(t, "Message", *message)
	require.Error(t, Fail(t.Context(), f.scope.Pool, "other", id, "code", "Message", "queued"))
}
