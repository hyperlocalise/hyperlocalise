package memorymatch

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/require"
)

// cutOffQuerier serves rows in id order after the id given, failing a read after cutEvery rows
// as a statement timeout or dropped connection would.
type cutOffQuerier struct {
	ids, sources []string
	cutEvery     int
	queries      int
	failFirst    bool
}

func (q *cutOffQuerier) Query(_ context.Context, _ string, args ...any) (pgx.Rows, error) {
	q.queries++
	if q.failFirst && q.queries == 1 {
		return nil, errors.New("connection refused")
	}
	after, _ := args[3].(string)
	through, _ := args[4].(string)
	start := 0
	for start < len(q.ids) && after != "" && q.ids[start] <= after {
		start++
	}
	end := len(q.ids)
	for end > start && through != "" && q.ids[end-1] > through {
		end--
	}
	return &cutOffRows{q: q, next: start, end: end, limit: start + q.cutEvery}, nil
}

type cutOffRows struct {
	q     *cutOffQuerier
	next  int
	end   int
	limit int
	row   int
	err   error
}

func (r *cutOffRows) Next() bool {
	if r.next >= r.end {
		return false
	}
	if r.q.cutEvery > 0 && r.next >= r.limit {
		r.err = errors.New("canceling statement due to statement timeout")
		return false
	}
	r.row = r.next
	r.next++
	return true
}

func (r *cutOffRows) Scan(dest ...any) error {
	*dest[0].(*string) = r.q.ids[r.row]
	*dest[1].(*string) = r.q.sources[r.row]
	return nil
}

func (r *cutOffRows) Err() error                                   { return r.err }
func (r *cutOffRows) Close()                                       {}
func (r *cutOffRows) CommandTag() pgconn.CommandTag                { return pgconn.CommandTag{} }
func (r *cutOffRows) FieldDescriptions() []pgconn.FieldDescription { return nil }
func (r *cutOffRows) Values() ([]any, error)                       { return nil, nil }
func (r *cutOffRows) RawValues() [][]byte                          { return nil }
func (r *cutOffRows) Conn() *pgx.Conn                              { return nil }
func (r *cutOffRows) TypeMap() *pgtype.Map                         { return nil }

func scopeEntries(n int) ([]string, []string) {
	ids := make([]string, n)
	sources := make([]string, n)
	words := []string{"save", "your", "changes", "delete", "file", "open", "settings", "upload"}
	for i := range n {
		ids[i] = fmt.Sprintf("%08d-0000-4000-8000-000000000000", i)
		sources[i] = fmt.Sprintf("%s %s %s %d", words[i%len(words)], words[(i/3)%len(words)], words[(i/7)%len(words)], i%13)
	}
	return ids, sources
}

func TestMatchScopeResumesACutOffRead(t *testing.T) {
	ids, sources := scopeEntries(50)
	texts := []string{"save your changes", "delete file 3", "open settings", "upload changes 12", "nothing alike at all"}
	scope := Scope{MemoryIDs: []string{"m"}, SourceLocale: "en-US", TargetLocale: "fr-FR"}

	whole, err := MatchScope(t.Context(), &cutOffQuerier{ids: ids, sources: sources}, scope, texts, ScopeOptions{SliceEntries: 8})
	require.NoError(t, err)
	require.Equal(t, 50, whole.Entries)

	cut := &cutOffQuerier{ids: ids, sources: sources, cutEvery: 7}
	resumed, err := MatchScope(t.Context(), cut, scope, texts, ScopeOptions{SliceEntries: 8})
	require.NoError(t, err)
	require.Equal(t, whole, resumed, "the same slices, so the same matches")
	require.Equal(t, 8, cut.queries)
}

func TestMatchScopeRangesOnSliceBoundariesMatchTheWholeScope(t *testing.T) {
	ids, sources := scopeEntries(50)
	texts := []string{"save your changes", "delete file 3", "open settings", "upload changes 12", "file file file", "zzzz qqqq"}
	scope := Scope{MemoryIDs: []string{"m"}, SourceLocale: "en-US", TargetLocale: "fr-FR"}
	q := &cutOffQuerier{ids: ids, sources: sources}
	whole, err := MatchScope(t.Context(), q, scope, texts, ScopeOptions{SliceEntries: 8})
	require.NoError(t, err)

	// Ranges of one, two and three slices of eight: (start, 8], (8, 24], (24, 48], (48, end].
	bounds := []string{"", ids[7], ids[23], ids[47], ""}
	merged := map[string]Match{}
	for _, text := range texts {
		merged[text] = Match{}
	}
	entries := 0
	for i := range len(bounds) - 1 {
		ranged := scope
		ranged.AfterID, ranged.ThroughID = bounds[i], bounds[i+1]
		part, err := MatchScope(t.Context(), q, ranged, texts, ScopeOptions{SliceEntries: 8})
		require.NoError(t, err)
		entries += part.Entries
		for text, match := range part.Matches {
			if match.Score > merged[text].Score {
				merged[text] = match
			}
		}
	}
	require.Equal(t, whole.Entries, entries)
	require.Equal(t, whole.Matches, merged)
}

func TestMatchScopeFailsWhenAReadMakesNoProgress(t *testing.T) {
	ids, sources := scopeEntries(10)
	scope := Scope{MemoryIDs: []string{"m"}, SourceLocale: "en-US", TargetLocale: "fr-FR"}

	_, err := MatchScope(t.Context(), &cutOffQuerier{ids: ids, sources: sources, failFirst: true}, scope, []string{"save"}, ScopeOptions{})
	require.ErrorContains(t, err, "connection refused")

	_, err = MatchScope(t.Context(), &cutOffQuerier{ids: ids, sources: sources, cutEvery: 0, failFirst: false}, scope, []string{"save"}, ScopeOptions{})
	require.NoError(t, err)
}

// memoryQuerier serves the entries of the memories a query names, in id order after the id given.
type memoryQuerier struct {
	sources map[string][]string
	asked   [][]string
}

func (q *memoryQuerier) Query(_ context.Context, _ string, args ...any) (pgx.Rows, error) {
	memoryIDs := args[0].([]string)
	q.asked = append(q.asked, memoryIDs)
	entries := &cutOffQuerier{}
	for _, id := range memoryIDs {
		for i, source := range q.sources[id] {
			entries.ids = append(entries.ids, fmt.Sprintf("%s-%d", id, i))
			entries.sources = append(entries.sources, source)
		}
	}
	return entries.Query(context.Background(), "", args...)
}

func TestMatchScopeTakesTheMatchPenaltyOff(t *testing.T) {
	q := &memoryQuerier{sources: map[string][]string{
		"old":     {"save your changes", "open the settings"},
		"trusted": {"save your changes!", "delete the file"},
	}}
	scope := Scope{MemoryIDs: []string{"old", "trusted"}, SourceLocale: "en-US", TargetLocale: "fr-FR", Penalties: map[string]int{"old": 10}}
	result, err := MatchScope(t.Context(), q, scope, []string{"save your changes", "open the settings", "delete the file"}, ScopeOptions{})
	require.NoError(t, err)
	require.Equal(t, [][]string{{"trusted"}, {"old"}}, q.asked)
	require.Equal(t, "save your changes!", result.Matches["save your changes"].NormalizedText, "closer than an exact match less its penalty")
	require.Equal(t, Match{Score: 90, NormalizedText: "open the settings", HasText: true}, result.Matches["open the settings"])
	require.Equal(t, 100, result.Matches["delete the file"].Score)

	// Once every text is as good as the penalized memory could make it, that memory is not read.
	q.asked = nil
	_, err = MatchScope(t.Context(), q, scope, []string{"delete the file"}, ScopeOptions{})
	require.NoError(t, err)
	require.Equal(t, [][]string{{"trusted"}}, q.asked)
}
