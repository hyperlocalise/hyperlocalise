package reportcapture

import (
	"cmp"
	"context"
	"crypto/md5"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strconv"

	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
	"github.com/jackc/pgx/v5"
)

// MatchAlgorithmVersion is MATCH_ALGORITHM_VERSION, recorded on each analysis.
const MatchAlgorithmVersion = 3

// Entry is one source string of the file: its key (the analysis's segment id) and text.
type Entry struct {
	Key        string
	SourceText string
}

// AnalysisInput is one language of a file job, as file-locale-memory.ts passes it to
// captureAnalysis.
type AnalysisInput struct {
	OrganizationID string
	ProjectID      string
	JobID          string
	SourceLocale   string
	TargetLocale   string
	// Entries in file order. Their order decides which copy of a text is the repetition; it is put
	// in the order of a JavaScript object built from them, as the web app records it.
	Entries []Entry
	// SavedKeys are the strings the project already had translated, left out of Entries. An
	// earlier attempt of the job may have recorded them as work: that is taken back, unless the
	// job finished them itself.
	SavedKeys []string
	// MemoryIDs are the project's attached memories without a match penalty
	// (projecttm.ExactMemoryIDs). An exact match is looked up in them to tell an in-context match
	// (101).
	MemoryIDs []string
	// Scores is each distinct source text's best memory score, 0 to 100 (MatchScope, or
	// ScoresFromMatches). A text it does not hold scores 0, as an unmatched text does.
	Scores map[string]int
	// WithoutMemory records the strings with no match band, for a caller that could not read the
	// memory ("unavailable").
	WithoutMemory bool
}

// ScoresFromMatches takes the scores out of memorymatch's matches, keyed by source text.
func ScoresFromMatches(matches map[string]memorymatch.Match) map[string]int {
	scores := make(map[string]int, len(matches))
	for text, match := range matches {
		scores[text] = match.Score
	}
	return scores
}

type analysisRow struct {
	segmentID      string
	sourceRevision string
	words          int
	characters     int
	charsWithSpace int
	matchScore     *int
	bucket         string
}

// CaptureAnalysis ports writeReportingAnalysis for a file job (captureAnalysis/recordAnalysis
// with segmentContexts keyed by the string key): it records each string of one language with its
// word and character counts and memory band, makes earlier analyses of changed texts not current,
// and marks the strings for the daily summary. Running it again for the same strings changes
// nothing but the marks. It returns the strings it marked.
//
// It writes in one transaction opened from db (a savepoint when db is a transaction). The web
// app's captureAnalysis logs and drops a failure; the caller decides here.
func CaptureAnalysis(ctx context.Context, db DB, in AnalysisInput) ([]SummaryMark, error) {
	if in.JobID == "" {
		return nil, errors.New("capture analysis: job id is required")
	}
	if err := startReporting(ctx, db, in.OrganizationID); err != nil {
		return nil, err
	}
	// A job another TMS runs is recorded by its own sync, not here.
	var ownJob bool
	if err := db.QueryRow(ctx, `SELECT EXISTS (
			SELECT 1 FROM jobs j
			LEFT JOIN external_job_details e ON e.job_id = j.id
			WHERE j.id = $1 AND j.organization_id = $2::uuid AND j.project_id = $3 AND e.job_id IS NULL)`,
		in.JobID, in.OrganizationID, in.ProjectID).Scan(&ownJob); err != nil {
		return nil, fmt.Errorf("read analysis job: %w", err)
	}
	if !ownJob {
		return nil, nil
	}
	entries := objectOrder(in.Entries)
	withMemory := !in.WithoutMemory

	// Exact matches translated under the string's own key are in context (101).
	inContext := map[string]bool{}
	if withMemory && len(in.MemoryIDs) > 0 {
		var candidates []Entry
		for _, entry := range entries {
			if in.Scores[entry.SourceText] == ExactMatchScore {
				candidates = append(candidates, entry)
			}
		}
		if len(candidates) > 0 {
			found, err := inContextMemoryUnits(ctx, db, in, candidates)
			if err != nil {
				// The strings keep their exact (100) score.
				slog.WarnContext(ctx, "reporting_in_context_match_unavailable", "jobId", in.JobID, "error", err)
			} else {
				inContext = found
			}
		}
	}

	revisionOf := map[string]string{}
	var uniqueRevisions []string
	for _, entry := range entries {
		if _, ok := revisionOf[entry.SourceText]; !ok {
			revision := sourceRevision(entry.SourceText)
			revisionOf[entry.SourceText] = revision
			uniqueRevisions = append(uniqueRevisions, revision)
		}
	}

	tx, err := db.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin analysis: %w", err)
	}
	defer rollback(ctx, tx)
	// One writer at a time per job, language and step: two captures of different source texts
	// for one string could otherwise each mark the old row stale and both new rows stay current.
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,
		AnalysisScopeLockKey(in.OrganizationID, in.JobID, in.TargetLocale)); err != nil {
		return nil, fmt.Errorf("lock analysis scope: %w", err)
	}
	ownSegments := make(map[string]bool, len(entries))
	for _, entry := range entries {
		ownSegments[entry.Key] = true
	}
	recordedEarlier, err := revisionsRecordedEarlier(ctx, tx, in, ownSegments, uniqueRevisions)
	if err != nil {
		return nil, err
	}
	// A copy is a repetition by the hash of the raw text, within this call as across runs.
	seen := map[string]bool{}
	rows := make([]analysisRow, len(entries))
	for i, entry := range entries {
		revision := revisionOf[entry.SourceText]
		repetition := seen[revision] || recordedEarlier[revision]
		seen[revision] = true
		var score *int
		if withMemory {
			value := in.Scores[entry.SourceText]
			if inContext[entry.SourceText+"\x00"+contextKey(entry.Key)] {
				value = InContextMatchScore
			}
			score = &value
		}
		without, with := CountSourceCharacters(entry.SourceText, in.SourceLocale)
		rows[i] = analysisRow{
			segmentID:      entry.Key,
			sourceRevision: revision,
			words:          CountSourceWords(entry.SourceText, in.SourceLocale),
			characters:     without,
			charsWithSpace: with,
			matchScore:     score,
			bucket:         MatchBucket(score, repetition),
		}
	}

	for start := 0; start < len(rows); start += batchSize {
		batch := rows[start:min(start+batchSize, len(rows))]
		segmentIDs := make([]string, len(batch))
		revisions := make([]string, len(batch))
		words := make([]int32, len(batch))
		characters := make([]int32, len(batch))
		withSpaces := make([]int32, len(batch))
		scores := make([]*int32, len(batch))
		buckets := make([]string, len(batch))
		for i, row := range batch {
			segmentIDs[i], revisions[i], buckets[i] = row.segmentID, row.sourceRevision, row.bucket
			words[i], characters[i], withSpaces[i] = int32(row.words), int32(row.characters), int32(row.charsWithSpace)
			if row.matchScore != nil {
				score := int32(*row.matchScore)
				scores[i] = &score
			}
		}
		// Only a current analysis of a different text stops being current: a re-save of the same
		// text keeps its row as it is.
		if _, err := tx.Exec(ctx, `UPDATE reporting_analyses SET is_current = false
			WHERE job_id = $1 AND organization_id = $2::uuid AND segment_id = ANY($3::text[])
				AND target_locale = $4 AND step = $5 AND is_current
				AND (segment_id, source_revision) NOT IN (SELECT * FROM unnest($3::text[], $6::text[]))`,
			in.JobID, in.OrganizationID, segmentIDs, in.TargetLocale, stepTranslation, revisions); err != nil {
			return nil, fmt.Errorf("supersede analyses: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO reporting_analyses (organization_id, project_id, job_id,
				step, segment_id, source_revision, source_locale, target_locale, words, characters,
				characters_with_spaces, billable, match_score, bucket, algorithm_version)
			SELECT $1::uuid, $2, $3, $4, r.segment_id, r.source_revision, $5, $6, r.words, r.characters,
				r.characters_with_spaces, false, r.match_score, r.bucket, $7
			FROM unnest($8::text[], $9::text[], $10::int[], $11::int[], $12::int[], $13::int[], $14::text[])
				WITH ORDINALITY AS r(segment_id, source_revision, words, characters, characters_with_spaces, match_score, bucket, n)
			ORDER BY r.n
			ON CONFLICT (organization_id, job_id, segment_id, source_revision, target_locale, step)
			DO UPDATE SET is_current = true`,
			in.OrganizationID, in.ProjectID, in.JobID, stepTranslation, in.SourceLocale, in.TargetLocale,
			MatchAlgorithmVersion, segmentIDs, revisions, words, characters, withSpaces, scores, buckets); err != nil {
			return nil, fmt.Errorf("write analyses: %w", err)
		}
	}
	marks := make([]SummaryMark, len(rows))
	for i, row := range rows {
		marks[i] = SummaryMark{ProjectID: in.ProjectID, SegmentID: row.segmentID}
	}
	released, err := releaseSavedStrings(ctx, tx, in)
	if err != nil {
		return nil, err
	}
	marks = append(marks, released...)
	if err := MarkSummaryStrings(ctx, tx, in.OrganizationID, marks); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit analysis: %w", err)
	}
	return marks, nil
}

// releaseSavedStrings takes the strings the project already had translated out of the job's work,
// where an earlier attempt recorded them and did not finish them. It returns the ones it changed.
func releaseSavedStrings(ctx context.Context, tx pgx.Tx, in AnalysisInput) ([]SummaryMark, error) {
	var released []SummaryMark
	if len(in.SavedKeys) == 0 {
		return released, nil
	}
	// A job's first attempt has recorded nothing of them, and later ones little.
	rows, err := tx.Query(ctx, `SELECT segment_id FROM reporting_analyses
		WHERE job_id = $1 AND organization_id = $2::uuid AND target_locale = $3 AND step = $4 AND is_current`,
		in.JobID, in.OrganizationID, in.TargetLocale, stepTranslation)
	if err != nil {
		return nil, fmt.Errorf("find saved strings: %w", err)
	}
	recorded := map[string]struct{}{}
	var segmentID string
	if _, err := pgx.ForEachRow(rows, []any{&segmentID}, func() error {
		recorded[segmentID] = struct{}{}
		return nil
	}); err != nil {
		return nil, fmt.Errorf("find saved strings: %w", err)
	}
	keys := []string{}
	for _, key := range in.SavedKeys {
		if _, ok := recorded[key]; ok {
			keys = append(keys, key)
		}
	}
	for start := 0; start < len(keys); start += batchSize {
		rows, err := tx.Query(ctx, `UPDATE reporting_analyses a SET is_current = false
			WHERE a.job_id = $1 AND a.organization_id = $2::uuid AND a.segment_id = ANY($3::text[])
				AND a.target_locale = $4 AND a.step = $5 AND a.is_current
				AND NOT EXISTS (SELECT 1 FROM reporting_activity c
					WHERE c.organization_id = a.organization_id
						AND c.operation_key = 'completion:' || a.id || ':' || a.step)
			RETURNING a.segment_id`,
			in.JobID, in.OrganizationID, keys[start:min(start+batchSize, len(keys))], in.TargetLocale, stepTranslation)
		if err != nil {
			return nil, fmt.Errorf("release saved strings: %w", err)
		}
		if _, err := pgx.ForEachRow(rows, []any{&segmentID}, func() error {
			released = append(released, SummaryMark{ProjectID: in.ProjectID, SegmentID: segmentID})
			return nil
		}); err != nil {
			return nil, fmt.Errorf("release saved strings: %w", err)
		}
	}
	return released, nil
}

// AnalysisScopeLockKey ports analysisScopeLockKey for a job's translation step: the advisory
// lock the web app and this package both take before writing a job language's analyses.
func AnalysisScopeLockKey(organizationID, jobID, targetLocale string) string {
	return "reporting-analysis:" + organizationID + ":job:" + jobID + ":" + targetLocale + ":" + stepTranslation
}

// contextKey is memoryEntryContextKey for a file string, whose memory unit is keyed by the string
// key and has no context note: md5 of the key and U+001F. Keep in step with
// memoryinterchange.ContextKey and the generated memory_entries.context_key column.
func contextKey(segmentKey string) string {
	if segmentKey == "" {
		return ""
	}
	sum := md5.Sum([]byte(segmentKey + "\x1f"))
	return hex.EncodeToString(sum[:])
}

// inContextMemoryUnits ports inContextMemoryUnits: the `sourceText\0contextKey` pairs of the
// exact matches that the memory holds an approved unit for in that context. It reads in a
// savepoint, so a failure leaves a caller's transaction usable.
func inContextMemoryUnits(ctx context.Context, db DB, in AnalysisInput, candidates []Entry) (map[string]bool, error) {
	found := map[string]bool{}
	tx, err := db.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer rollback(ctx, tx)
	for start := 0; start < len(candidates); start += batchSize {
		batch := candidates[start:min(start+batchSize, len(candidates))]
		normalized, texts, keys := distinctSet(), distinctSet(), distinctSet()
		for _, candidate := range batch {
			if key := contextKey(candidate.Key); key != "" {
				normalized.add(memorymatch.NormalizeSourceText(candidate.SourceText))
				texts.add(candidate.SourceText)
				keys.add(key)
			}
		}
		if len(keys.values) == 0 {
			continue
		}
		rows, err := tx.Query(ctx, `SELECT source_text, context_key FROM memory_entries
			WHERE memory_id = ANY($1::uuid[]) AND source_locale = $2 AND target_locale = $3
				AND review_status = 'approved' AND normalized_source_text = ANY($4::text[])
				AND source_text = ANY($5::text[]) AND context_key = ANY($6::text[])`,
			in.MemoryIDs, in.SourceLocale, in.TargetLocale, normalized.values, texts.values, keys.values)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var text, key string
			if err := rows.Scan(&text, &key); err != nil {
				rows.Close()
				return nil, err
			}
			found[text+"\x00"+key] = true
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}
	return found, nil
}

// revisionsRecordedEarlier ports revisionsRecordedEarlier: source revisions with a current
// analysis under another string of the same job, language and step. A copy recorded earlier,
// even in another run, makes this one a repetition.
func revisionsRecordedEarlier(ctx context.Context, tx pgx.Tx, in AnalysisInput, ownSegments map[string]bool, revisions []string) (map[string]bool, error) {
	found := map[string]bool{}
	for start := 0; start < len(revisions); start += batchSize {
		rows, err := tx.Query(ctx, `SELECT segment_id, source_revision FROM reporting_analyses
			WHERE organization_id = $1::uuid AND job_id = $2 AND target_locale = $3 AND step = $4
				AND is_current AND source_revision = ANY($5::text[])`,
			in.OrganizationID, in.JobID, in.TargetLocale, stepTranslation, revisions[start:min(start+batchSize, len(revisions))])
		if err != nil {
			return nil, fmt.Errorf("read recorded revisions: %w", err)
		}
		for rows.Next() {
			var segmentID, revision string
			if err := rows.Scan(&segmentID, &revision); err != nil {
				rows.Close()
				return nil, fmt.Errorf("read recorded revisions: %w", err)
			}
			if !ownSegments[segmentID] {
				found[revision] = true
			}
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, fmt.Errorf("read recorded revisions: %w", err)
		}
	}
	return found, nil
}

type orderedSet struct {
	seen   map[string]bool
	values []string
}

func distinctSet() *orderedSet { return &orderedSet{seen: map[string]bool{}} }

func (s *orderedSet) add(value string) {
	if !s.seen[value] {
		s.seen[value] = true
		s.values = append(s.values, value)
	}
}

// objectOrder puts entries in the order of the JavaScript object the web app builds from them
// (Object.fromEntries): a key given twice keeps its first place and its last text, and keys that
// are array indexes ("0", "17") come first in numeric order.
func objectOrder(entries []Entry) []Entry {
	placed := make(map[string]bool, len(entries))
	var indexes, others []Entry
	for _, entry := range entries {
		if placed[entry.Key] {
			continue
		}
		placed[entry.Key] = true
		if isArrayIndex(entry.Key) {
			indexes = append(indexes, entry)
		} else {
			others = append(others, entry)
		}
	}
	last := make(map[string]string, len(entries))
	for _, entry := range entries {
		last[entry.Key] = entry.SourceText
	}
	sortByIndex(indexes)
	ordered := append(indexes, others...)
	for i := range ordered {
		ordered[i].SourceText = last[ordered[i].Key]
	}
	return ordered
}

// isArrayIndex is whether a JavaScript property key is an array index: a canonical decimal
// integer below 2^32 - 1.
func isArrayIndex(key string) bool {
	if key == "" || (len(key) > 1 && key[0] == '0') {
		return false
	}
	value, err := strconv.ParseUint(key, 10, 64)
	return err == nil && value < 1<<32-1
}

func sortByIndex(entries []Entry) {
	slices.SortFunc(entries, func(a, b Entry) int { return cmp.Compare(indexOf(a.Key), indexOf(b.Key)) })
}

func indexOf(key string) uint64 {
	value, _ := strconv.ParseUint(key, 10, 64)
	return value
}
