package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// A string's QA history in one locale: the project's published scans, newest first, each with
// what it found on this string, and the string's revisions over the same time with the QA
// checks run when each was written. Pages by scan, not by finding, so a string that a daily
// scan flags every day still costs one page per 20 scans.
//
// A scan that left no finding on the string either passed it or did not check it. The scan's
// scope, the keys it could not check, and when the key was created tell the two apart, so no
// row is written per string per scan.

const (
	qaSegmentHistoryDefaultLimit = 20
	qaSegmentHistoryMaxLimit     = 50
	// Bounds the revisions one page returns, however busy the string was.
	qaSegmentHistoryMaxRevisions = 200
)

type qaSegmentHistoryCursor struct {
	CreatedAt time.Time `json:"c"`
	ID        uuid.UUID `json:"i"`
}

func encodeQaSegmentHistoryCursor(cursor qaSegmentHistoryCursor) string {
	encoded, _ := json.Marshal(cursor)
	return base64.RawURLEncoding.EncodeToString(encoded)
}

func decodeQaSegmentHistoryCursor(raw string) (*qaSegmentHistoryCursor, error) {
	if raw == "" {
		return nil, nil
	}
	decoded, err := base64.RawURLEncoding.DecodeString(raw)
	if err != nil {
		return nil, err
	}
	var cursor qaSegmentHistoryCursor
	if err := json.Unmarshal(decoded, &cursor); err != nil || cursor.ID == uuid.Nil || cursor.CreatedAt.IsZero() {
		return nil, errors.New("invalid cursor")
	}
	return &cursor, nil
}

type qaSegmentHistoryQuery struct {
	keyID  uuid.UUID
	locale string
	limit  int
	cursor *qaSegmentHistoryCursor
}

func parseQaSegmentHistoryQuery(r *http.Request) (qaSegmentHistoryQuery, error) {
	invalid := qaReportFailure(400, "invalid_qa_report_query", "Invalid QA report query")
	keyID, err := uuid.Parse(r.PathValue("keyId"))
	if err != nil {
		return qaSegmentHistoryQuery{}, invalid
	}
	q := r.URL.Query()
	query := qaSegmentHistoryQuery{keyID: keyID, locale: strings.TrimSpace(q.Get("locale")), limit: qaSegmentHistoryDefaultLimit}
	if query.locale == "" || len(query.locale) > 32 {
		return qaSegmentHistoryQuery{}, invalid
	}
	if raw := strings.TrimSpace(q.Get("limit")); raw != "" {
		n, parseErr := strconv.Atoi(raw)
		if parseErr != nil || n < 1 || n > qaSegmentHistoryMaxLimit {
			return qaSegmentHistoryQuery{}, invalid
		}
		query.limit = n
	}
	query.cursor, err = decodeQaSegmentHistoryCursor(strings.TrimSpace(q.Get("cursor")))
	if err != nil {
		return qaSegmentHistoryQuery{}, invalid
	}
	return query, nil
}

type qaSegmentHistoryFinding struct {
	ID             string  `json:"id"`
	CheckType      string  `json:"checkType"`
	Severity       string  `json:"severity"`
	Status         string  `json:"status"`
	Message        string  `json:"message"`
	Origin         string  `json:"origin"`
	TargetText     string  `json:"targetText"`
	IgnoreReason   *string `json:"ignoreReason"`
	ReviewedBy     *string `json:"reviewedBy"`
	ReviewedAt     *string `json:"reviewedAt"`
	MqmDimension   *string `json:"mqmDimension"`
	MqmSubcategory *string `json:"mqmSubcategory"`
	MqmSeverity    *string `json:"mqmSeverity"`
}

type qaSegmentHistoryRun struct {
	ID          string  `json:"id"`
	Source      string  `json:"source"`
	SourceRef   *string `json:"sourceRef"`
	StartedAt   string  `json:"startedAt"`
	CompletedAt *string `json:"completedAt"`
	// Coverage is issues, passed or not_checked.
	Coverage string `json:"coverage"`
	// NotCheckedReason is out_of_scope, could_not_check or not_created.
	NotCheckedReason *string                   `json:"notCheckedReason"`
	Findings         []qaSegmentHistoryFinding `json:"findings"`
}

type qaSegmentHistoryRevision struct {
	ID         string          `json:"id"`
	Text       string          `json:"text"`
	Status     string          `json:"status"`
	Provenance string          `json:"provenance"`
	Origin     string          `json:"origin"`
	ActorKind  string          `json:"actorKind"`
	Actor      *string         `json:"actor"`
	JobID      *string         `json:"jobId"`
	CreatedAt  string          `json:"createdAt"`
	QaCheck    json.RawMessage `json:"qaCheck"`
}

func formatQaHistoryTime(value time.Time) string {
	return value.UTC().Format(time.RFC3339Nano)
}

func formatQaHistoryTimePtr(value *time.Time) *string {
	if value == nil {
		return nil
	}
	formatted := formatQaHistoryTime(*value)
	return &formatted
}

// qaRunScope is the part of the project a narrowed scan checked, as `summary.scope` records it.
// An empty scope is a project-wide scan. Older scans record one file in RepositorySourceFileID;
// a workflow scan of several files or of chosen strings records the lists.
type qaRunScope struct {
	RepositorySourceFileID  string   `json:"repositorySourceFileId"`
	RepositorySourceFileIDs []string `json:"repositorySourceFileIds"`
	TranslationKeyIDs       []string `json:"translationKeyIds"`
	TargetLocales           []string `json:"targetLocales"`
}

// covers says whether the scope includes the key in the locale.
func (scope qaRunScope) covers(keyID string, keyFileID *string, locale string) bool {
	keyFile := ""
	if keyFileID != nil {
		keyFile = *keyFileID
	}
	if scope.RepositorySourceFileID != "" && keyFile != scope.RepositorySourceFileID {
		return false
	}
	if scope.RepositorySourceFileIDs != nil && !slices.Contains(scope.RepositorySourceFileIDs, keyFile) {
		return false
	}
	if scope.TranslationKeyIDs != nil && !slices.Contains(scope.TranslationKeyIDs, keyID) {
		return false
	}
	if len(scope.TargetLocales) > 0 && !slices.Contains(scope.TargetLocales, locale) {
		return false
	}
	return true
}

// qaRunCoverage says whether a published scan checked the string, from its scope and the keys
// it could not check. found is whether the scan left a finding on it.
func qaRunCoverage(found bool, keyCreatedAt, runStartedAt time.Time, scope qaRunScope, keyID string, keyFileID *string, locale string, unchecked bool) (string, *string) {
	notChecked := func(reason string) (string, *string) { return "not_checked", &reason }
	if found {
		return "issues", nil
	}
	if keyCreatedAt.After(runStartedAt) {
		return notChecked("not_created")
	}
	if !scope.covers(keyID, keyFileID, locale) {
		return notChecked("out_of_scope")
	}
	if unchecked {
		return notChecked("could_not_check")
	}
	return "passed", nil
}

func (api *qaReportAPI) segmentQaHistoryHandler(r *http.Request, actor qaReportActor) (any, int, error) {
	project, err := api.withOwnedProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	query, err := parseQaSegmentHistoryQuery(r)
	if err != nil {
		return nil, 0, err
	}
	if !project.canReadLocale(query.locale) {
		return nil, 0, qaReportFailure(404, "translation_key_not_found", "Translation key not found")
	}
	return api.segmentQaHistory(r.Context(), actor, project.ID, query)
}

func (api *qaReportAPI) segmentQaHistory(ctx context.Context, actor qaReportActor, projectID string, query qaSegmentHistoryQuery) (any, int, error) {
	var (
		keyCreatedAt  time.Time
		keyFileID     *string
		translationID *string
	)
	err := api.pool.QueryRow(ctx, `
        select k.created_at, k.repository_source_file_id::text,
            (select t.id::text from project_translations t
             where t.translation_key_id = k.id and t.target_locale = $4 and t.organization_id = k.organization_id)
        from project_translation_keys k
        where k.organization_id = $1 and k.project_id = $2 and k.id = $3`,
		actor.organizationID, projectID, query.keyID, query.locale,
	).Scan(&keyCreatedAt, &keyFileID, &translationID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, qaReportFailure(404, "translation_key_not_found", "Translation key not found")
	}
	if err != nil {
		return nil, 0, err
	}

	runs, nextCursor, err := api.segmentHistoryRuns(ctx, actor.organizationID, projectID, query, keyCreatedAt, keyFileID)
	if err != nil {
		return nil, 0, err
	}
	if err := api.attachSegmentHistoryFindings(ctx, actor.organizationID, query, runs); err != nil {
		return nil, 0, err
	}
	window := api.history.window(ctx, actor.organizationID)
	revisions, olderHidden := []qaSegmentHistoryRevision{}, false
	if translationID != nil {
		revisions, olderHidden, err = api.segmentHistoryRevisions(ctx, actor.organizationID, *translationID, query, nextCursor, window)
		if err != nil {
			return nil, 0, err
		}
	}
	history := map[string]any{
		"translationKeyId": query.keyID.String(),
		"targetLocale":     query.locale,
		"runs":             runs,
		"revisions":        revisions,
		"nextCursor":       nil,
		"historyDays":      window.days,
		"olderHidden":      olderHidden,
	}
	if nextCursor != nil {
		history["nextCursor"] = encodeQaSegmentHistoryCursor(*nextCursor)
	}
	return map[string]any{"history": history}, 200, nil
}

// segmentHistoryRuns reads one page of the project's published scans and how each covered the key.
func (api *qaReportAPI) segmentHistoryRuns(ctx context.Context, organizationID, projectID string, query qaSegmentHistoryQuery, keyCreatedAt time.Time, keyFileID *string) ([]qaSegmentHistoryRun, *qaSegmentHistoryCursor, error) {
	args := []any{organizationID, projectID, query.keyID.String(), query.limit + 1}
	cursorSQL := ""
	if query.cursor != nil {
		cursorSQL = ` and (r.created_at, r.id) < ($5, $6)`
		args = append(args, query.cursor.CreatedAt, query.cursor.ID)
	}
	// Runs from before the source column read as manual; a scheduled one still says so in trigger.
	rows, err := api.pool.Query(ctx, `
        select r.id, r.created_at,
            case when r.trigger = 'scheduled' then 'scheduled' else r.source end,
            r.source_ref, coalesce(r.started_at, r.created_at), r.completed_at,
            coalesce(r.summary->'scope', '{}'::jsonb),
            coalesce((r.progress->>'uncheckedOverflow')::boolean, false)
                or coalesce(r.progress->'uncheckedKeyIds', '[]'::jsonb) ? $3
        from translation_qa_runs r
        where r.organization_id = $1 and r.project_id = $2 and r.status = 'succeeded'`+cursorSQL+`
        order by r.created_at desc, r.id desc
        limit $4`, args...)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()

	runs := []qaSegmentHistoryRun{}
	var last qaSegmentHistoryCursor
	var hasMore bool
	for rows.Next() {
		var (
			id                   uuid.UUID
			createdAt, startedAt time.Time
			completedAt          *time.Time
			source               string
			sourceRef            *string
			scopeRaw             []byte
			unchecked            bool
		)
		if err := rows.Scan(&id, &createdAt, &source, &sourceRef, &startedAt, &completedAt, &scopeRaw, &unchecked); err != nil {
			return nil, nil, err
		}
		if len(runs) == query.limit {
			hasMore = true
			break
		}
		var scope qaRunScope
		_ = json.Unmarshal(scopeRaw, &scope)
		// Coverage is settled once findings are attached; keep the inputs it needs until then.
		coverage, reason := qaRunCoverage(false, keyCreatedAt, startedAt, scope, query.keyID.String(), keyFileID, query.locale, unchecked)
		runs = append(runs, qaSegmentHistoryRun{
			ID:               id.String(),
			Source:           source,
			SourceRef:        sourceRef,
			StartedAt:        formatQaHistoryTime(startedAt),
			CompletedAt:      formatQaHistoryTimePtr(completedAt),
			Coverage:         coverage,
			NotCheckedReason: reason,
			Findings:         []qaSegmentHistoryFinding{},
		})
		last = qaSegmentHistoryCursor{CreatedAt: createdAt, ID: id}
	}
	if err := rows.Err(); err != nil {
		return nil, nil, err
	}
	if !hasMore {
		return runs, nil, nil
	}
	return runs, &last, nil
}

// attachSegmentHistoryFindings adds the key's findings in each run and marks those runs as having issues.
func (api *qaReportAPI) attachSegmentHistoryFindings(ctx context.Context, organizationID string, query qaSegmentHistoryQuery, runs []qaSegmentHistoryRun) error {
	if len(runs) == 0 {
		return nil
	}
	runIDs := make([]string, 0, len(runs))
	byRun := make(map[string]int, len(runs))
	for i, run := range runs {
		runIDs = append(runIDs, run.ID)
		byRun[run.ID] = i
	}
	rows, err := api.pool.Query(ctx, `
        select f.run_id::text, f.id::text, f.check_type, f.severity, f.status, f.message, f.origin, f.target_text,
            f.ignore_reason, u.first_name, u.last_name, u.email, f.reviewed_at,
            f.mqm_dimension, f.mqm_subcategory, f.mqm_severity
        from translation_qa_findings f
        left join users u on u.id = f.reviewed_by_user_id
        where f.translation_key_id = $2 and f.target_locale = $3 and f.run_id = any($4::uuid[])
            and f.organization_id = $1
        order by f.run_id, f.severity, f.check_type, f.id`,
		organizationID, query.keyID, query.locale, runIDs)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var (
			runID              string
			finding            qaSegmentHistoryFinding
			first, last, email *string
			reviewedAt         *time.Time
		)
		if err := rows.Scan(&runID, &finding.ID, &finding.CheckType, &finding.Severity, &finding.Status, &finding.Message,
			&finding.Origin, &finding.TargetText, &finding.IgnoreReason, &first, &last, &email, &reviewedAt,
			&finding.MqmDimension, &finding.MqmSubcategory, &finding.MqmSeverity); err != nil {
			return err
		}
		// A scan resolving an older finding stamps reviewed_at without a person.
		if finding.Status != "resolved" {
			finding.ReviewedBy = formatEditorCatAuthor(first, last, email)
		}
		finding.ReviewedAt = formatQaHistoryTimePtr(reviewedAt)
		index, ok := byRun[runID]
		if !ok {
			continue
		}
		runs[index].Findings = append(runs[index].Findings, finding)
		runs[index].Coverage = "issues"
		runs[index].NotCheckedReason = nil
	}
	return rows.Err()
}

// segmentHistoryRevisions returns the revisions written during the page's runs, plus the one
// current when its oldest run was created. On the last page it returns the older ones too, so the
// first versions show even before any scan.
//
// A page's lower bound is the next page's cursor, its oldest run's created_at, which is also the
// next page's upper bound. A bound at the run's started_at instead would lose the revisions written
// while that run waited to start: newer than the next page's cursor, older than this page's bound.
//
// Versions from before the plan's window are left out, as in the string's own history, and the second
// result says so. The current one always shows.
func (api *qaReportAPI) segmentHistoryRevisions(ctx context.Context, organizationID, translationID string, query qaSegmentHistoryQuery, nextCursor *qaSegmentHistoryCursor, window activityLogWindow) ([]qaSegmentHistoryRevision, bool, error) {
	var upper *time.Time
	if query.cursor != nil {
		upper = &query.cursor.CreatedAt
	}
	var lower *time.Time
	if nextCursor != nil {
		lower = &nextCursor.CreatedAt
	}
	rows, err := api.pool.Query(ctx, `
        (select r.id::text, r.text, r.status::text, r.provenance::text, r.origin::text, r.actor_kind,
            u.first_name, u.last_name, u.email, r.source_job_id, r.created_at, r.qa_check,
            r.id = (select latest.id from project_translation_revisions latest
                where latest.translation_id = $1 order by latest.created_at desc, latest.id desc limit 1)
         from project_translation_revisions r
         left join users u on u.id = r.actor_user_id
         where r.translation_id = $1 and r.organization_id = $2
            and ($3::timestamptz is null or r.created_at < $3)
            and ($4::timestamptz is null or r.created_at >= $4)
         order by r.created_at desc, r.id desc
         limit $5)
        union all
        (select r.id::text, r.text, r.status::text, r.provenance::text, r.origin::text, r.actor_kind,
            u.first_name, u.last_name, u.email, r.source_job_id, r.created_at, r.qa_check,
            r.id = (select latest.id from project_translation_revisions latest
                where latest.translation_id = $1 order by latest.created_at desc, latest.id desc limit 1)
         from project_translation_revisions r
         left join users u on u.id = r.actor_user_id
         where r.translation_id = $1 and r.organization_id = $2 and $4::timestamptz is not null
            and r.created_at < $4
         order by r.created_at desc, r.id desc
         limit 1)
        order by 11 desc, 1 desc`,
		translationID, organizationID, upper, lower, qaSegmentHistoryMaxRevisions)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()
	revisions := []qaSegmentHistoryRevision{}
	olderHidden := false
	for rows.Next() {
		var (
			revision           qaSegmentHistoryRevision
			first, last, email *string
			createdAt          time.Time
			qaCheck            []byte
			isCurrent          bool
		)
		if err := rows.Scan(&revision.ID, &revision.Text, &revision.Status, &revision.Provenance, &revision.Origin,
			&revision.ActorKind, &first, &last, &email, &revision.JobID, &createdAt, &qaCheck, &isCurrent); err != nil {
			return nil, false, err
		}
		if window.hides(createdAt) && !isCurrent {
			olderHidden = true
			continue
		}
		if revision.ActorKind == "user" {
			revision.Actor = formatEditorCatAuthor(first, last, email)
		}
		revision.CreatedAt = formatQaHistoryTime(createdAt)
		if len(qaCheck) > 0 {
			revision.QaCheck = qaCheck
		} else {
			revision.QaCheck = json.RawMessage("null")
		}
		revisions = append(revisions, revision)
	}
	return revisions, olderHidden, rows.Err()
}
