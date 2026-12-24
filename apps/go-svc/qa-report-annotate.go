package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// qaSameFindingSQL matches every stored copy of a finding's diagnostic snapshot, across scans
// of the same rule, the same way reviews do. IS NOT DISTINCT FROM keeps null
// translation_key_id rows together; key keeps deleted keys apart.
const qaSameFindingSQL = `f.organization_id = selected.organization_id and f.project_id = selected.project_id
        and f.translation_key_id is not distinct from selected.translation_key_id
        and f.key = selected.key
        and f.target_locale = selected.target_locale
        and f.check_type = selected.check_type and f.message = selected.message
        and f.source_text = selected.source_text and f.target_text = selected.target_text
        and f.rule_version = selected.rule_version
        and f.span_start is not distinct from selected.span_start
        and f.span_end is not distinct from selected.span_end`

const qaAnnotationCommentLimit = 1000

type qaMqmClassification struct {
	Dimension   string `json:"dimension"`
	Subcategory string `json:"subcategory"`
	Severity    string `json:"severity"`
}

func (c *qaMqmClassification) validate() error {
	c.Subcategory = strings.TrimSpace(c.Subcategory)
	if !validQaMqmDimension(c.Dimension) || !validQaMqmSeverity(c.Severity) ||
		(c.Subcategory != "" && !validQaMqmSubcategory(c.Dimension, c.Subcategory)) {
		return qaReportFailure(400, "invalid_qa_classification", "Choose an MQM dimension, an optional subcategory of it, and a severity")
	}
	return nil
}

func qaOptionalString(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}

// loadReviewableFinding loads one finding the actor may change: in an accessible project and
// on that project's latest successful project-wide scan.
func (api *qaReportAPI) loadReviewableFinding(ctx context.Context, actor qaReportActor, rawID string) (qaFindingRow, error) {
	notFound := qaReportFailure(404, "qa_finding_not_found", "Finding not found")
	id, err := uuid.Parse(rawID)
	if err != nil {
		return qaFindingRow{}, notFound
	}
	findings, err := api.loadFindingsForPromote(ctx, actor.organizationID, []uuid.UUID{id})
	if err != nil {
		return qaFindingRow{}, err
	}
	if len(findings) != 1 {
		return qaFindingRow{}, notFound
	}
	if err := api.assertFindingsAccessible(ctx, actor, findings); err != nil {
		return qaFindingRow{}, notFound
	}
	if err := api.assertFindingsOnLatestSucceededRuns(ctx, actor.organizationID, findings); err != nil {
		return qaFindingRow{}, err
	}
	return findings[0], nil
}

type qaAnnotationBody struct {
	qaMqmClassification
	SpanStart *int   `json:"spanStart"`
	SpanEnd   *int   `json:"spanEnd"`
	Comment   string `json:"comment"`
}

// markedTokens checks the comment and reads the marked span of target. The
// span is in UTF-16 offsets of the translation, as the browser counts. It returns the related
// tokens to store: the marked text, or none.
func (body *qaAnnotationBody) markedTokens(target string) ([]byte, []string, error) {
	body.Comment = strings.TrimSpace(body.Comment)
	if utf8.RuneCountInString(body.Comment) > qaAnnotationCommentLimit {
		return nil, nil, qaReportFailure(400, "invalid_qa_annotation", "Keep the comment under 1000 characters")
	}
	if (body.SpanStart == nil) != (body.SpanEnd == nil) {
		return nil, nil, qaReportFailure(400, "invalid_qa_annotation", "Mark a span with both a start and an end")
	}
	marked := ""
	if body.SpanStart != nil {
		marked = qaUTF16Slice(target, *body.SpanStart, *body.SpanEnd)
		if marked == "" {
			return nil, nil, qaReportFailure(400, "invalid_qa_annotation", "The marked text is not in the translation")
		}
	}
	relatedTokens := []string{}
	if strings.TrimSpace(marked) != "" {
		relatedTokens = append(relatedTokens, marked)
	}
	tokens, err := json.Marshal(relatedTokens)
	if err != nil {
		return nil, nil, err
	}
	return tokens, relatedTokens, nil
}

// annotateFindingHandler adds an MQM error a reviewer marked by hand to the segment of an
// existing finding.
func (api *qaReportAPI) annotateFindingHandler(r *http.Request, actor qaReportActor) (any, int, error) {
	if !actor.canPromoteFindings() {
		return nil, 0, qaReportFailure(403, "forbidden", "You cannot review findings")
	}
	var body qaAnnotationBody
	if err := readQaReportBody(r, &body); err != nil {
		return nil, 0, err
	}
	if err := body.validate(); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	anchor, err := api.loadReviewableFinding(ctx, actor, r.PathValue("findingId"))
	if err != nil {
		return nil, 0, err
	}
	tokens, relatedTokens, err := body.markedTokens(anchor.TargetText)
	if err != nil {
		return nil, 0, err
	}

	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var id string
	err = tx.QueryRow(ctx, `insert into translation_qa_findings (
            run_id, organization_id, project_id, translation_key_id, translation_id, source_path, key,
            target_locale, check_type, severity, category, message, related_tokens, source_text,
            target_text, origin, mqm_dimension, mqm_subcategory, mqm_severity, span_start, span_end,
            classified_by_user_id, classified_at)
        select run_id, organization_id, project_id, translation_key_id, translation_id, source_path, key,
            target_locale, $3, $4, 'mqm', $5, $6::jsonb, source_text, target_text, 'reviewer', $7, $8, $9,
            $10, $11, $12, now()
        from translation_qa_findings where organization_id = $1 and id = $2
        returning id::text`,
		actor.organizationID, anchor.ID, qaReviewerAnnotationCheckType, qaLegacySeverity(body.Severity),
		body.Comment, tokens, body.Dimension, qaOptionalString(body.Subcategory), body.Severity,
		body.SpanStart, body.SpanEnd, actor.userID).Scan(&id)
	if err != nil {
		return nil, 0, err
	}
	marked := anchor
	marked.CheckType = qaReviewerAnnotationCheckType
	if err := insertQaSegmentActivity(ctx, tx, actor, qaActivityErrorMarked, qaSegmentActivitiesFromFindings([]qaFindingRow{marked}),
		map[string]any{"mqmDimension": body.Dimension, "mqmSeverity": body.Severity}); err != nil {
		return nil, 0, err
	}
	if err := api.commitQaAnnotation(ctx, tx, actor.organizationID, anchor.RunID); err != nil {
		return nil, 0, err
	}
	return qaAnnotationResponse(id, anchor.RunID, body, relatedTokens), 201, nil
}

func (api *qaReportAPI) commitQaAnnotation(ctx context.Context, tx pgx.Tx, organizationID string, runID uuid.UUID) error {
	runIDs := []uuid.UUID{runID}
	if err := refreshQaRunCounts(ctx, tx, runIDs); err != nil {
		return err
	}
	if err := api.rescoreQaRuns(ctx, tx, organizationID, runIDs); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func qaAnnotationResponse(id string, runID uuid.UUID, body qaAnnotationBody, relatedTokens []string) map[string]any {
	return map[string]any{"finding": map[string]any{
		"id": id, "runId": runID.String(), "checkType": qaReviewerAnnotationCheckType,
		"severity": qaLegacySeverity(body.Severity), "message": body.Comment, "relatedTokens": relatedTokens,
	}}
}

type qaTranslationAnnotationBody struct {
	qaAnnotationBody
	TranslationKeyID string `json:"translationKeyId"`
	TargetLocale     string `json:"targetLocale"`
}

// qaUntranslatedCheckTypes flag a segment the scan found untranslated, which its score leaves
// out of the word count.
var qaUntranslatedCheckTypes = []string{"not_localized", "whitespace_only"}

// annotateTranslationHandler adds an MQM error a reviewer marked on a translation that may have
// no finding, to the project's latest successful scored project-wide scan. Source and target
// text come from the current translation.
//
// The score divides penalties by the source words of the translated segments the scan
// counted, so the segment must be one of them: a visible key in a scored locale, translated
// when the scan started (key and translation existed then and the scan did not flag it
// untranslated). A segment added since needs a new scan.
func (api *qaReportAPI) annotateTranslationHandler(r *http.Request, actor qaReportActor) (any, int, error) {
	if !actor.canPromoteFindings() {
		return nil, 0, qaReportFailure(403, "forbidden", "You cannot review findings")
	}
	var body qaTranslationAnnotationBody
	if err := readQaReportBody(r, &body); err != nil {
		return nil, 0, err
	}
	if err := body.validate(); err != nil {
		return nil, 0, err
	}
	notFound := qaReportFailure(404, "qa_translation_not_found", "Translation not found")
	keyID, err := uuid.Parse(body.TranslationKeyID)
	body.TargetLocale = strings.TrimSpace(body.TargetLocale)
	if err != nil || body.TargetLocale == "" {
		return nil, 0, notFound
	}
	ctx := r.Context()
	project, err := api.withOwnedProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	if !project.canReadLocale(body.TargetLocale) {
		return nil, 0, notFound
	}

	var runID uuid.UUID
	var runCreatedAt time.Time
	var rawQuality []byte
	err = api.pool.QueryRow(ctx, `select id, created_at, summary->'quality' from translation_qa_runs
        where organization_id = $1 and project_id = $2 and status = 'succeeded' and `+qaProjectWideRunSQL+`
        order by completed_at desc nulls last, created_at desc limit 1`,
		actor.organizationID, project.ID).Scan(&runID, &runCreatedAt, &rawQuality)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, qaReportFailure(409, "qa_scan_not_found", "Run a QA scan of the whole project first")
	}
	if err != nil {
		return nil, 0, err
	}
	var quality qaQuality
	if len(rawQuality) == 0 || json.Unmarshal(rawQuality, &quality) != nil {
		return nil, 0, qaReportFailure(409, "qa_scan_not_scored", "The latest QA scan has no score. Turn on Score scans and run a new scan")
	}
	if _, ok := quality.ByLocale[body.TargetLocale]; !ok {
		return nil, 0, qaReportFailure(409, "qa_segment_not_scanned", "The latest QA scan did not score this language")
	}

	var translationID uuid.UUID
	var key, sourceText, targetText string
	var sourcePath *string
	var keyCreatedAt, translationCreatedAt time.Time
	err = api.pool.QueryRow(ctx, `select t.id, k.key, f.source_path, k.source_text, t.text,
            k.created_at, t.created_at
        from project_translation_keys k
        join project_translations t on t.translation_key_id = k.id and t.organization_id = k.organization_id
            and t.target_locale = $4
        left join repository_source_files f on f.id = k.repository_source_file_id
        where k.organization_id = $1 and k.project_id = $2 and k.id = $3 and not k.is_hidden`,
		actor.organizationID, project.ID, keyID, body.TargetLocale).Scan(
		&translationID, &key, &sourcePath, &sourceText, &targetText, &keyCreatedAt, &translationCreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, notFound
	}
	if err != nil {
		return nil, 0, err
	}
	if strings.TrimSpace(targetText) == "" {
		return nil, 0, qaReportFailure(400, "invalid_qa_annotation", "Mark errors on a translated string")
	}
	var flaggedUntranslated bool
	if err := api.pool.QueryRow(ctx, `select exists (select 1 from translation_qa_findings
            where run_id = $1 and translation_key_id = $2 and target_locale = $3 and check_type = any($4))`,
		runID, keyID, body.TargetLocale, qaUntranslatedCheckTypes).Scan(&flaggedUntranslated); err != nil {
		return nil, 0, err
	}
	if flaggedUntranslated || keyCreatedAt.After(runCreatedAt) || translationCreatedAt.After(runCreatedAt) {
		return nil, 0, qaReportFailure(409, "qa_segment_not_scanned", "This translation was added after the latest QA scan. Run a new scan to mark errors on it")
	}
	tokens, relatedTokens, err := body.markedTokens(targetText)
	if err != nil {
		return nil, 0, err
	}

	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var id string
	err = tx.QueryRow(ctx, `insert into translation_qa_findings (
            run_id, organization_id, project_id, translation_key_id, translation_id, source_path, key,
            target_locale, check_type, severity, category, message, related_tokens, source_text,
            target_text, origin, mqm_dimension, mqm_subcategory, mqm_severity, span_start, span_end,
            classified_by_user_id, classified_at)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'mqm', $11, $12::jsonb, $13, $14, 'reviewer',
            $15, $16, $17, $18, $19, $20, now())
        returning id::text`,
		runID, actor.organizationID, project.ID, keyID, translationID, sourcePath, key, body.TargetLocale,
		qaReviewerAnnotationCheckType, qaLegacySeverity(body.Severity), body.Comment, tokens, sourceText,
		targetText, body.Dimension, qaOptionalString(body.Subcategory), body.Severity, body.SpanStart,
		body.SpanEnd, actor.userID).Scan(&id)
	if err != nil {
		return nil, 0, err
	}
	keyIDText := keyID.String()
	if err := insertQaSegmentActivity(ctx, tx, actor, qaActivityErrorMarked, qaSegmentActivitiesFromFindings([]qaFindingRow{{
		ProjectID: project.ID, TranslationKeyID: &keyIDText, SourcePath: sourcePath, TargetLocale: body.TargetLocale,
		CheckType: qaReviewerAnnotationCheckType,
	}}), map[string]any{"mqmDimension": body.Dimension, "mqmSeverity": body.Severity}); err != nil {
		return nil, 0, err
	}
	if err := api.commitQaAnnotation(ctx, tx, actor.organizationID, runID); err != nil {
		return nil, 0, err
	}
	return qaAnnotationResponse(id, runID, body.qaAnnotationBody, relatedTokens), 201, nil
}

type qaClassificationBody struct {
	qaMqmClassification
	// Reset puts an automatic check's finding back on its default dimension and severity.
	Reset bool `json:"reset"`
}

// classifyFindingHandler changes a finding's MQM dimension, subcategory and severity, for
// every stored copy of its snapshot so the next scan keeps the reviewer's call.
func (api *qaReportAPI) classifyFindingHandler(r *http.Request, actor qaReportActor) (any, int, error) {
	if !actor.canPromoteFindings() {
		return nil, 0, qaReportFailure(403, "forbidden", "You cannot review findings")
	}
	var body qaClassificationBody
	if err := readQaReportBody(r, &body); err != nil {
		return nil, 0, err
	}
	if !body.Reset {
		if err := body.validate(); err != nil {
			return nil, 0, err
		}
	}
	ctx := r.Context()
	finding, err := api.loadReviewableFinding(ctx, actor, r.PathValue("findingId"))
	if err != nil {
		return nil, 0, err
	}
	var origin string
	if err := api.pool.QueryRow(ctx, `select origin from translation_qa_findings where id = $1`, finding.ID).Scan(&origin); err != nil {
		return nil, 0, err
	}
	if body.Reset && origin != "automatic" {
		return nil, 0, qaReportFailure(400, "invalid_qa_classification", "Only an automatic check's finding has a default to go back to")
	}

	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	runIDs, err := qaSameFindingRunIDs(ctx, tx, actor.organizationID, finding.ID)
	if err != nil {
		return nil, 0, err
	}
	if body.Reset {
		_, err = tx.Exec(ctx, `update translation_qa_findings f set mqm_dimension = null,
                mqm_subcategory = null, mqm_severity = null, classified_by_user_id = null, classified_at = null
            from translation_qa_findings selected
            where selected.id = $2 and selected.organization_id = $1 and `+qaSameFindingSQL,
			actor.organizationID, finding.ID)
	} else {
		// An automatic finding keeps its check's error or warning; the others follow MQM.
		_, err = tx.Exec(ctx, `update translation_qa_findings f set mqm_dimension = $3,
                mqm_subcategory = $4, mqm_severity = $5,
                severity = case when f.origin = 'automatic' then f.severity else $6 end,
                classified_by_user_id = $7, classified_at = now()
            from translation_qa_findings selected
            where selected.id = $2 and selected.organization_id = $1 and `+qaSameFindingSQL,
			actor.organizationID, finding.ID, body.Dimension, qaOptionalString(body.Subcategory), body.Severity,
			qaLegacySeverity(body.Severity), actor.userID)
	}
	if err != nil {
		return nil, 0, err
	}
	if origin != "automatic" {
		if err := refreshQaRunCounts(ctx, tx, runIDs); err != nil {
			return nil, 0, err
		}
	}
	if err := api.rescoreQaRuns(ctx, tx, actor.organizationID, runIDs); err != nil {
		return nil, 0, err
	}
	classification := map[string]any{"reset": true}
	if !body.Reset {
		classification = map[string]any{"mqmDimension": body.Dimension, "mqmSeverity": body.Severity}
	}
	if err := insertQaSegmentActivity(ctx, tx, actor, qaActivityFindingReclassified,
		qaSegmentActivitiesFromFindings([]qaFindingRow{finding}), classification); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	return map[string]any{"finding": map[string]any{"id": finding.ID.String()}}, 200, nil
}

// deleteAnnotationHandler removes an error a reviewer marked by hand, with every stored copy.
// Automatic findings cannot be deleted; they are ignored instead.
func (api *qaReportAPI) deleteAnnotationHandler(r *http.Request, actor qaReportActor) (any, int, error) {
	if !actor.canPromoteFindings() {
		return nil, 0, qaReportFailure(403, "forbidden", "You cannot review findings")
	}
	ctx := r.Context()
	finding, err := api.loadReviewableFinding(ctx, actor, r.PathValue("findingId"))
	if err != nil {
		return nil, 0, err
	}
	if finding.CheckType != qaReviewerAnnotationCheckType {
		return nil, 0, qaReportFailure(400, "qa_finding_not_annotation", "Only errors a reviewer marked can be removed")
	}
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	runIDs, err := qaSameFindingRunIDs(ctx, tx, actor.organizationID, finding.ID)
	if err != nil {
		return nil, 0, err
	}
	if _, err := tx.Exec(ctx, `delete from translation_qa_findings f
        using translation_qa_findings selected
        where selected.id = $2 and selected.organization_id = $1 and f.origin = 'reviewer' and `+qaSameFindingSQL,
		actor.organizationID, finding.ID); err != nil {
		return nil, 0, err
	}
	if err := refreshQaRunCounts(ctx, tx, runIDs); err != nil {
		return nil, 0, err
	}
	if err := api.rescoreQaRuns(ctx, tx, actor.organizationID, runIDs); err != nil {
		return nil, 0, err
	}
	if err := insertQaSegmentActivity(ctx, tx, actor, qaActivityErrorRemoved,
		qaSegmentActivitiesFromFindings([]qaFindingRow{finding}), nil); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	return map[string]any{"finding": map[string]any{"id": finding.ID.String(), "deleted": true}}, 200, nil
}

func qaSameFindingRunIDs(ctx context.Context, db dictionaryDB, organizationID string, findingID uuid.UUID) ([]uuid.UUID, error) {
	rows, err := db.Query(ctx, `select distinct f.run_id from translation_qa_findings f
        join translation_qa_findings selected on selected.id = $2 and selected.organization_id = $1
        where `+qaSameFindingSQL, organizationID, findingID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var runIDs []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		runIDs = append(runIDs, id)
	}
	return runIDs, rows.Err()
}

type qaScoreRunBody struct {
	OrganizationID string `json:"organizationId"`
	ProjectID      string `json:"projectId"`
	RunID          string `json:"runId"`
	// WordCountByLocale is the source words of each locale's translated segments, which the
	// score covers. TotalWordCountByLocale has every checked segment, translated or not.
	WordCountByLocale      map[string]int `json:"wordCountByLocale"`
	TotalWordCountByLocale map[string]int `json:"totalWordCountByLocale"`
}

// internalScore scores a finishing scan for the web app's QA workflow. It returns the score
// without storing it: the workflow writes it with the rest of the run's summary. The quality
// is null when the project does not score translations.
func (api *qaReportAPI) internalScore(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if api.pool == nil {
		writeQaReportError(w, r, "availability", qaReportFailure(503, "qa_report_unavailable", "QA report service unavailable"))
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), qaReportRequestTimeout)
	defer cancel()
	r.Body = http.MaxBytesReader(w, r.Body, qaReportBodyLimit)
	var body qaScoreRunBody
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeQaReportError(w, r, "decode", qaReportFailure(400, "invalid_qa_score", "Invalid QA score payload"))
		return
	}
	runID, err := uuid.Parse(body.RunID)
	if err != nil || body.OrganizationID == "" || body.ProjectID == "" {
		writeQaReportError(w, r, "decode", qaReportFailure(400, "invalid_qa_score", "Invalid QA score payload"))
		return
	}
	var policy []byte
	err = api.pool.QueryRow(ctx, `select p.qa_scoring_policy from translation_qa_runs r
        join projects p on p.id = r.project_id and p.organization_id = r.organization_id
        where r.id = $1 and r.organization_id = $2 and r.project_id = $3`,
		runID, body.OrganizationID, body.ProjectID).Scan(&policy)
	if errors.Is(err, pgx.ErrNoRows) {
		writeQaReportError(w, r, "load_run", qaReportFailure(404, "not_found", "QA run not found"))
		return
	}
	if err != nil {
		writeQaReportError(w, r, "load_run", err)
		return
	}
	setting := resolveQaScoringSetting(policy)
	if !setting.Enabled {
		qaReportJSON(ctx, w, http.StatusOK, map[string]any{"quality": nil})
		return
	}
	findings, err := loadQaScoringFindings(ctx, api.pool, runID)
	if err != nil {
		writeQaReportError(w, r, "tally", err)
		return
	}
	quality := newQaQuality(setting, body.WordCountByLocale, body.TotalWordCountByLocale, findings)
	qaReportJSON(ctx, w, http.StatusOK, map[string]any{"quality": quality})
}
