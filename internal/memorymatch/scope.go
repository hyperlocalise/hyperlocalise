package memorymatch

import (
	"context"
	"fmt"
	"runtime"

	"github.com/jackc/pgx/v5"
)

const (
	// SliceEntries is how many entries are indexed at a time, the same as the web app's
	// MEMORY_SLICE_ENTRIES, so ties resolve to the same entry text on both paths. The index takes
	// about 16 MB per 50,000 sentence-length entries; long sections can take 20 times that.
	SliceEntries = 50_000
	// scanBelow: under this many texts a plain scan per text is cheaper than an index.
	scanBelow = 4
)

// Querier reads rows; *pgxpool.Pool satisfies it.
type Querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// Scope is the memories and locale pair matched against, optionally only the entries with an id
// after AfterID and up to ThroughID. A range that starts and ends on slice boundaries (every
// SliceEntries entries in id order) is read in the same slices as the whole scope, so matching
// the ranges one by one, an earlier range keeping a tie, gives the scope's matches.
type Scope struct {
	MemoryIDs    []string
	SourceLocale string
	TargetLocale string
	AfterID      string
	ThroughID    string
}

// ScopeOptions tunes MatchScope; the zero value uses SliceEntries and every core.
type ScopeOptions struct {
	SliceEntries int
	Workers      int
}

// ScopeResult is each distinct text's best match and how many entries were read.
type ScopeResult struct {
	Matches map[string]Match
	Entries int
}

// MatchScope finds each text's closest approved entry in the scope, reading the entries from
// Postgres in id order a slice at a time and keeping each text's best match, so a large memory is
// never held whole. The next slice is read while the current one is matched. It scores exactly as
// the web app's findBestMemoryMatches does.
func MatchScope(ctx context.Context, db Querier, scope Scope, texts []string, options ScopeOptions) (ScopeResult, error) {
	texts = distinctTexts(texts)
	result := ScopeResult{Matches: make(map[string]Match, len(texts))}
	for _, text := range texts {
		result.Matches[text] = Match{}
	}
	if len(scope.MemoryIDs) == 0 || len(texts) == 0 {
		return result, nil
	}
	sliceEntries := options.SliceEntries
	if sliceEntries <= 0 {
		sliceEntries = SliceEntries
	}
	workers := options.Workers
	if workers <= 0 {
		workers = runtime.GOMAXPROCS(0)
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	slices := make(chan scopeSlice, 1)
	go readScope(ctx, db, scope, sliceEntries, slices)
	for slice := range slices {
		if slice.err != nil {
			return result, slice.err
		}
		result.Entries += len(slice.sources)
		var matches []Match
		if len(texts) < scanBelow {
			matches = NewScan(slice.sources).BestMatches(texts, workers)
		} else {
			matches = NewIndexForQueries(slice.sources, texts).BestMatches(texts, workers)
		}
		// An earlier slice keeps a tie, as the web app's slices do.
		for i, text := range texts {
			if matches[i].Score > result.Matches[text].Score {
				result.Matches[text] = matches[i]
			}
		}
	}
	return result, ctx.Err()
}

type scopeSlice struct {
	sources []string
	err     error
}

// readScope reads the scope's approved source texts in id order, sending them in slices of
// sliceEntries. One sorted read replaces a query per slice, each of which would scan and sort the
// whole scope again; the slices are the same, so scores are too. A read cut off part way (a
// statement timeout, a dropped connection) resumes after the last id read, once per id reached.
func readScope(ctx context.Context, db Querier, scope Scope, sliceEntries int, out chan<- scopeSlice) {
	defer close(out)
	send := func(slice scopeSlice) bool {
		select {
		case out <- slice:
			return true
		case <-ctx.Done():
			return false
		}
	}
	sources := make([]string, 0, min(sliceEntries, 4096))
	after := scope.AfterID
	for {
		last, err := readScopeFrom(ctx, db, scope, after, func(source string) bool {
			sources = append(sources, source)
			if len(sources) < sliceEntries {
				return true
			}
			full := sources
			sources = make([]string, 0, min(sliceEntries, 4096))
			return send(scopeSlice{sources: full})
		})
		if err == nil {
			break
		}
		if ctx.Err() != nil {
			return
		}
		if last == "" {
			// Nothing read since the last attempt: the failure is not a cut-off read.
			send(scopeSlice{err: err})
			return
		}
		after = last
	}
	if len(sources) > 0 {
		send(scopeSlice{sources: sources})
	}
}

// readScopeFrom streams the scope's approved source texts with an id after `after` (all when
// empty) in id order to yield, until yield returns false or the rows end. It returns the last id
// read in this call, empty when it read none.
func readScopeFrom(ctx context.Context, db Querier, scope Scope, after string, yield func(string) bool) (string, error) {
	rows, err := db.Query(ctx, `select id::text, source_text from memory_entries
        where memory_id = any($1::uuid[]) and source_locale = $2 and target_locale = $3
            and review_status = 'approved' and ($4 = '' or id > $4::uuid)
            and ($5 = '' or id <= $5::uuid)
        order by id`,
		scope.MemoryIDs, scope.SourceLocale, scope.TargetLocale, after, scope.ThroughID)
	if err != nil {
		return "", fmt.Errorf("read memory entries: %w", err)
	}
	defer rows.Close()
	last := ""
	for rows.Next() {
		var id, source string
		if err := rows.Scan(&id, &source); err != nil {
			return last, fmt.Errorf("read memory entry: %w", err)
		}
		last = id
		if !yield(source) {
			return last, nil
		}
	}
	if err := rows.Err(); err != nil {
		return last, fmt.Errorf("read memory entries: %w", err)
	}
	return last, nil
}

func distinctTexts(texts []string) []string {
	seen := make(map[string]struct{}, len(texts))
	distinct := make([]string, 0, len(texts))
	for _, text := range texts {
		if _, ok := seen[text]; ok {
			continue
		}
		seen[text] = struct{}{}
		distinct = append(distinct, text)
	}
	return distinct
}
