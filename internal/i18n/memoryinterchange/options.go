package memoryinterchange

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/memoryentries"
)

// Memory entry review statuses (memory_entries.review_status).
const (
	REVIEW_STATUS_APPROVED = "approved"
	REVIEW_STATUS_PENDING  = "pending"
	REVIEW_STATUS_REJECTED = "rejected"
)

// Import conflict modes: what an import does with a unit whose source an existing entry
// already holds.
const (
	// IMPORT_CONFLICT_MODE_ADD keeps the existing entry and skips the unit. Units that match an
	// entry by external key (TMX tuid) still update it.
	IMPORT_CONFLICT_MODE_ADD = "add"
	// IMPORT_CONFLICT_MODE_OVERWRITE replaces the existing entry's translation with the unit's.
	IMPORT_CONFLICT_MODE_OVERWRITE = "overwrite"
)

// EXPORT_REVIEW_STATUS_ALL exports entries of every review status.
const EXPORT_REVIEW_STATUS_ALL = "all"

// Metadata keys an import writes on memory_entries.metadata. context matches the key the entry
// detail view reads; the external* keys keep the source tool's dates and authors.
const (
	METADATA_CONTEXT_KEY             = "context"
	MetadataSegmentKey               = "segmentKey"
	MetadataExternalProject          = "externalProject"
	METADATA_EXTERNAL_CREATED_AT_KEY = "externalCreatedAt"
	METADATA_EXTERNAL_UPDATED_AT_KEY = "externalUpdatedAt"
	METADATA_EXTERNAL_CREATED_BY_KEY = "externalCreatedBy"
	METADATA_EXTERNAL_UPDATED_BY_KEY = "externalUpdatedBy"
)

// Statuses of a finished import (memory_import_attempts.status).
const (
	ImportStatusCompleted           = "completed"
	ImportStatusPartiallySuccessful = "partially_successful"
	ImportStatusFailed              = "failed"
)

// The failure an import records when nothing in the file could be read. The reasons are in its
// diagnostics.
const (
	ImportFailureCode                = "memory_interchange_failed"
	ImportFailureNoImportableEntries = "memory import contains no importable translation units"
)

// ImportStatus returns how an import ended: failed when every unit was refused or the file could
// not be read, partially successful when only some were.
func ImportStatus(totalRead, failed int) string {
	switch {
	case failed == 0:
		return ImportStatusCompleted
	case totalRead == 0:
		return ImportStatusFailed
	default:
		return ImportStatusPartiallySuccessful
	}
}

// ImportOptions are the per-import choices a caller makes.
type ImportOptions struct {
	// ReviewStatus is the status imported entries get. A unit's own x-review-status prop can
	// only make it stricter (see StatusFor).
	ReviewStatus string
	// ConflictMode is IMPORT_CONFLICT_MODE_ADD or IMPORT_CONFLICT_MODE_OVERWRITE.
	ConflictMode string
}

// DefaultImportOptions marks imported entries for review and never replaces existing ones:
// a file from an unknown origin should not become approved memory or clobber reviewed text.
func DefaultImportOptions() ImportOptions {
	return ImportOptions{ReviewStatus: REVIEW_STATUS_PENDING, ConflictMode: IMPORT_CONFLICT_MODE_ADD}
}

// ParseImportOptions validates the raw option values. Empty values take the defaults.
func ParseImportOptions(reviewStatus, conflictMode string) (ImportOptions, error) {
	options := DefaultImportOptions()
	switch status := strings.ToLower(strings.TrimSpace(reviewStatus)); status {
	case "":
	case REVIEW_STATUS_APPROVED, REVIEW_STATUS_PENDING:
		options.ReviewStatus = status
	case "needs_review":
		options.ReviewStatus = REVIEW_STATUS_PENDING
	default:
		return ImportOptions{}, fmt.Errorf("import review status %q is not supported", reviewStatus)
	}
	switch mode := strings.ToLower(strings.TrimSpace(conflictMode)); mode {
	case "":
	case IMPORT_CONFLICT_MODE_ADD, IMPORT_CONFLICT_MODE_OVERWRITE:
		options.ConflictMode = mode
	default:
		return ImportOptions{}, fmt.Errorf("import conflict mode %q is not supported", conflictMode)
	}
	return options, nil
}

// Overwrite reports whether existing entries with the same source are replaced.
func (o ImportOptions) Overwrite() bool {
	return o.ConflictMode == IMPORT_CONFLICT_MODE_OVERWRITE
}

func reviewStatusRank(status string) int {
	switch status {
	case REVIEW_STATUS_REJECTED:
		return 2
	case REVIEW_STATUS_PENDING:
		return 1
	default:
		return 0
	}
}

// StatusFor returns the review status to store for a candidate: the import's status, or the
// unit's own status when that is stricter. A file can mark a unit rejected or pending, but it
// cannot approve a unit the importer chose to review.
func (o ImportOptions) StatusFor(candidate Candidate) string {
	status := o.ReviewStatus
	if status == "" {
		status = REVIEW_STATUS_PENDING
	}
	if reviewStatusRank(candidate.ReviewStatus) > reviewStatusRank(status) {
		return candidate.ReviewStatus
	}
	return status
}

// ImportMetadataJSON returns the metadata a candidate adds to its entry: its context and the
// source tool's dates and authors. It is "{}" when the candidate has none.
func ImportMetadataJSON(candidate Candidate) []byte {
	metadata := map[string]string{}
	if value := strings.TrimSpace(candidate.Context); value != "" {
		metadata[METADATA_CONTEXT_KEY] = value
	}
	if value := strings.TrimSpace(candidate.SegmentKey); value != "" {
		metadata[MetadataSegmentKey] = value
	}
	if value := strings.TrimSpace(candidate.Project); value != "" {
		metadata[MetadataExternalProject] = value
	}
	if candidate.CreatedAt != nil {
		metadata[METADATA_EXTERNAL_CREATED_AT_KEY] = candidate.CreatedAt.UTC().Format(time.RFC3339)
	}
	if candidate.ChangedAt != nil {
		metadata[METADATA_EXTERNAL_UPDATED_AT_KEY] = candidate.ChangedAt.UTC().Format(time.RFC3339)
	}
	if value := strings.TrimSpace(candidate.CreatedBy); value != "" {
		metadata[METADATA_EXTERNAL_CREATED_BY_KEY] = value
	}
	if value := strings.TrimSpace(candidate.ChangedBy); value != "" {
		metadata[METADATA_EXTERNAL_UPDATED_BY_KEY] = value
	}
	encoded, err := json.Marshal(metadata)
	if err != nil {
		return []byte("{}")
	}
	return encoded
}

// ExportFilter selects the entries an export writes.
type ExportFilter struct {
	SourceLocale string
	TargetLocale string
	// ReviewStatus is approved, pending, rejected, or "" for every status but archived.
	ReviewStatus string
	// AllProjectNames lets the export name every project of the memory's organization.
	AllProjectNames bool
	// ProjectIDs are the projects the export may name when AllProjectNames is off. The caller
	// lists only projects the person exporting can open.
	ProjectIDs []string
	// TargetLocales are the only target languages the person exporting may read, or nil for all.
	TargetLocales []string
	// EntryIDs are the only entries to export, or nil for every entry the other filters allow.
	EntryIDs []string
	// Matching exports only the entries the entry list shows for these filters, or nil.
	Matching *memoryentries.Filters
}

// ParseExportReviewStatus validates an export's reviewStatus option. Empty means approved only,
// so drafts and rejected entries never leave in an export by default; "all" returns "".
func ParseExportReviewStatus(raw string) (string, error) {
	switch status := strings.ToLower(strings.TrimSpace(raw)); status {
	case "":
		return REVIEW_STATUS_APPROVED, nil
	case EXPORT_REVIEW_STATUS_ALL:
		return "", nil
	case REVIEW_STATUS_APPROVED, REVIEW_STATUS_PENDING, REVIEW_STATUS_REJECTED:
		return status, nil
	default:
		return "", fmt.Errorf("export review status %q is not supported", raw)
	}
}

// ExportQuery returns the SQL and arguments that list a memory's entries for export, oldest
// first. Scan each row with ScanExportRow.
func ExportQuery(memoryID string, filter ExportFilter) (string, []any) {
	return exportQuery(memoryID, filter, ``, nil, 0)
}

// ExportSourceLocalesQuery returns the SQL and arguments of one row for ExportDocument.SourceLocale:
// the first and last source locale of the entries that ExportQuery lists. They are the same when
// every entry has it, and null when there are no entries.
func ExportSourceLocalesQuery(memoryID string, filter ExportFilter) (string, []any) {
	where, args := exportWhere(memoryID, filter)
	return `select min(e.source_locale), max(e.source_locale) from memory_entries e
		where ` + where + ` and e.source_locale<>''`, args
}

func exportWhere(memoryID string, filter ExportFilter) (string, []any) {
	where := `e.memory_id=$1`
	args := []any{memoryID}
	if filter.Matching != nil {
		where, args = memoryentries.Where(memoryID, nil, *filter.Matching)
	}
	if filter.EntryIDs != nil {
		args = append(args, filter.EntryIDs)
		where += ` and e.id=any($` + strconv.Itoa(len(args)) + `::uuid[])`
	}
	if filter.SourceLocale != "" {
		args = append(args, filter.SourceLocale)
		where += ` and e.source_locale=$` + strconv.Itoa(len(args))
	}
	if filter.TargetLocale != "" {
		args = append(args, filter.TargetLocale)
		where += ` and e.target_locale=$` + strconv.Itoa(len(args))
	}
	if filter.TargetLocales != nil {
		args = append(args, filter.TargetLocales)
		where += ` and e.target_locale=any($` + strconv.Itoa(len(args)) + `::text[])`
	}
	switch {
	case filter.ReviewStatus != "":
		args = append(args, filter.ReviewStatus)
		where += ` and e.review_status=$` + strconv.Itoa(len(args))
	case filter.Matching == nil && filter.EntryIDs == nil:
		where += ` and ` + memoryentries.NotArchivedSQL
	}
	return where, args
}

// exportQuery adds columns after ScanExportRow's. A limit of 0 is every entry.
func exportQuery(memoryID string, filter ExportFilter, columns string, after *ExportPosition, limit int) (string, []any) {
	where, args := exportWhere(memoryID, filter)
	if after != nil {
		args = append(args, after.createdAt, after.entryID)
		where += ` and (e.created_at, e.id) > ($` + strconv.Itoa(len(args)-1) + `, $` + strconv.Itoa(len(args)) + `::uuid)`
	}
	projectName, projectJoin := `''`, ``
	if filter.AllProjectNames || len(filter.ProjectIDs) > 0 {
		projectName = `coalesce(p.name, '')`
		projectJoin = `
		left join projects p on p.id=e.metadata->>'projectId' and p.organization_id=(select organization_id from memories where id=$1)`
		if !filter.AllProjectNames {
			args = append(args, filter.ProjectIDs)
			projectJoin += ` and p.id=any($` + strconv.Itoa(len(args)) + `::text[])`
		}
	}
	page := ``
	if limit > 0 {
		args = append(args, limit)
		page = ` limit $` + strconv.Itoa(len(args))
	}
	return `select e.source_locale, e.target_locale, e.source_text, e.target_text, e.match_score, e.external_key,
		e.review_status, e.metadata, e.created_at, e.updated_at,
		coalesce(nullif(trim(concat(coalesce(cu.first_name,''),' ',coalesce(cu.last_name,''))),''), cu.email, ''),
		coalesce(nullif(trim(concat(coalesce(mu.first_name,''),' ',coalesce(mu.last_name,''))),''), mu.email, ''),
		` + projectName + columns + `
		from memory_entries e
		left join users cu on cu.id=e.created_by_user_id
		left join users mu on mu.id=e.modified_by_user_id` + projectJoin + `
		where ` + where + ` order by e.created_at asc, e.id asc` + page, args
}

// ExportPosition is the place of an entry in an export.
type ExportPosition struct {
	createdAt time.Time
	entryID   string
}

// ExportPageQuery is ExportQuery for at most limit entries, from the one after a position, or from the
// first when it is nil. Scan each row with ScanExportPageRow. An export in pages holds neither the
// whole memory nor a database connection while the client downloads it.
func ExportPageQuery(memoryID string, filter ExportFilter, after *ExportPosition, limit int) (string, []any) {
	return exportQuery(memoryID, filter, `, e.created_at, e.id::text`, after, limit)
}

// ScanExportPageRow reads one ExportPageQuery row and its position.
func ScanExportPageRow(row RowScanner) (Candidate, ExportPosition, error) {
	var position ExportPosition
	candidate, err := ScanExportRow(positionScanner{row: row, position: &position})
	return candidate, position, err
}

// positionScanner reads a row's last two columns into position, and the others as asked.
type positionScanner struct {
	row      RowScanner
	position *ExportPosition
}

func (s positionScanner) Scan(dest ...any) error {
	return s.row.Scan(append(dest, &s.position.createdAt, &s.position.entryID)...)
}

// RowScanner is the Scan method of a database row.
type RowScanner interface {
	Scan(dest ...any) error
}

// ScanExportRow reads one ExportQuery row. Dates and authors recorded from an imported file
// win over the database's, so a round trip keeps the original tool's metadata.
func ScanExportRow(row RowScanner) (Candidate, error) {
	var candidate Candidate
	var metadata []byte
	var createdAt, updatedAt time.Time
	var createdBy, changedBy, project string
	if err := row.Scan(
		&candidate.SourceLocale, &candidate.TargetLocale, &candidate.SourceText, &candidate.TargetText,
		&candidate.MatchScore, &candidate.ExternalKey, &candidate.ReviewStatus, &metadata,
		&createdAt, &updatedAt, &createdBy, &changedBy, &project,
	); err != nil {
		return Candidate{}, err
	}
	applyExportMetadata(&candidate, metadata, createdAt, updatedAt, createdBy, changedBy)
	if project != "" {
		candidate.Project = project
	}
	return candidate, nil
}

func applyExportMetadata(candidate *Candidate, raw []byte, createdAt, updatedAt time.Time, createdBy, changedBy string) {
	var metadata map[string]any
	_ = json.Unmarshal(raw, &metadata)
	text := func(key string) string {
		value, _ := metadata[key].(string)
		return strings.TrimSpace(value)
	}
	date := func(key string, fallback time.Time) *time.Time {
		if parsed, err := time.Parse(time.RFC3339, text(key)); err == nil {
			utc := parsed.UTC()
			return &utc
		}
		if fallback.IsZero() {
			return nil
		}
		utc := fallback.UTC()
		return &utc
	}
	candidate.Context = text(METADATA_CONTEXT_KEY)
	candidate.SegmentKey = text(MetadataSegmentKey)
	candidate.Project = text(MetadataExternalProject)
	candidate.CreatedAt = date(METADATA_EXTERNAL_CREATED_AT_KEY, createdAt)
	candidate.ChangedAt = date(METADATA_EXTERNAL_UPDATED_AT_KEY, updatedAt)
	candidate.CreatedBy = firstNonEmpty(text(METADATA_EXTERNAL_CREATED_BY_KEY), strings.TrimSpace(createdBy))
	candidate.ChangedBy = firstNonEmpty(text(METADATA_EXTERNAL_UPDATED_BY_KEY), strings.TrimSpace(changedBy))
}
