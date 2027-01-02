package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/customfield"
	editor_export "github.com/hyperlocalise/hyperlocalise/internal/i18n/editor-export"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/projecttemplate"
	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/hyperlocalise/hyperlocalise/internal/visualcapture"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var errResourceNotFound = errors.New("resource not found")

type pagination struct {
	Offset int `json:"offset"`
	Limit  int `json:"limit"`
	Total  int `json:"total"`
	// NextCursor asks for the next page, on the lists that take a cursor. The last page has none.
	NextCursor string `json:"nextCursor,omitempty"`
}

// pageOf cuts page from a short list read whole, and sets its total.
func pageOf[T any](items []T, page pagination) ([]T, pagination) {
	page.Total = len(items)
	start := min(page.Offset, len(items))
	end := min(start+page.Limit, len(items))
	if items == nil {
		return []T{}, page
	}
	return items[start:end], page
}

type project struct {
	ID                   string   `json:"id"`
	Name                 string   `json:"name"`
	Identifier           string   `json:"identifier"`
	Description          string   `json:"description"`
	Source               string   `json:"source"`
	ExternalProviderKind *string  `json:"externalProviderKind"`
	ExternalProjectID    *string  `json:"externalProjectId"`
	SourceLocale         *string  `json:"sourceLocale"`
	TargetLocales        []string `json:"targetLocales"`
	ExternalProjectURL   *string  `json:"externalProjectUrl"`
	Active               bool     `json:"active"`
	// Pretranslation is how translation jobs fill strings before the model runs; null for
	// projects synced from an external TMS.
	Pretranslation *nativeproject.Pretranslation `json:"pretranslation"`
	// LocaleCodeMapping maps a project locale to the code exports use for it, e.g. pt-BR to pt_BR.
	LocaleCodeMapping map[string]string `json:"localeCodeMapping"`
	CreatedAt         time.Time         `json:"createdAt"`
	UpdatedAt         time.Time         `json:"updatedAt"`
}

type queryRecord struct {
	ID             string     `json:"id"`
	Identifier     string     `json:"identifier"`
	Number         int        `json:"number"`
	ProjectID      string     `json:"projectId"`
	ProjectName    string     `json:"projectName"`
	Title          string     `json:"title"`
	Description    string     `json:"description"`
	IssueType      string     `json:"issueType"`
	Status         string     `json:"status"`
	TargetLocale   *string    `json:"targetLocale"`
	SourcePath     *string    `json:"sourcePath"`
	SegmentID      *string    `json:"segmentId"`
	LinkKind       *string    `json:"linkKind"`
	LinkLabel      *string    `json:"linkLabel"`
	LinkURL        *string    `json:"linkUrl"`
	TemplateKey    *string    `json:"templateKey"`
	AssigneeUserID *string    `json:"assigneeUserId"`
	Key            *string    `json:"key"`
	SourceText     *string    `json:"sourceText"`
	Priority       *string    `json:"priority"`
	CreatedAt      time.Time  `json:"createdAt"`
	UpdatedAt      time.Time  `json:"updatedAt"`
	ResolvedAt     *time.Time `json:"resolvedAt"`
}

type queryFilters struct {
	ProjectID string
	Status    string
	IssueType string
	Priority  string
	Locale    string
	Assignee  string
	Search    string
	Sort      string
	SortDir   string
	Limit     int
	Offset    int
}

type resourceStore interface {
	listProjects(context.Context, principal, int, int) ([]project, int, error)
	getProject(context.Context, principal, string) (project, error)
	listQueries(context.Context, principal, queryFilters) ([]queryRecord, int, error)
	getQuery(context.Context, principal, string) (queryRecord, error)
	getProjectLocales(context.Context, principal, string) (projectLocales, error)
	listStrings(context.Context, principal, string, stringFilters) ([]translationString, int, error)
	getString(context.Context, principal, string, string) (translationString, error)
	createString(context.Context, principal, string, stringCreate) (translationString, error)
	updateString(context.Context, principal, string, string, stringPatch) (translationString, error)
	deleteString(context.Context, principal, string, string) error
	listTranslations(context.Context, principal, string, translationFilters) ([]translationRecord, int, error)
	listStringTranslations(context.Context, principal, string, string) ([]translationRecord, error)
	getStringTranslation(context.Context, principal, string, string, string) (translationRecord, error)
	putTranslation(context.Context, principal, string, string, string, translationWrite) (translationRecord, error)
	deleteTranslation(context.Context, principal, string, string, string) error
	listGlossaries(context.Context, principal, int, int) ([]glossary, int, error)
	getGlossary(context.Context, principal, string) (glossary, error)
	listGlossaryTerms(context.Context, principal, string, glossaryTermFilters) ([]glossaryTerm, int, error)
	createGlossaryTerm(context.Context, principal, string, glossaryTermCreate) (glossaryTerm, error)
	deleteGlossaryTerm(context.Context, principal, string, string) error
	listMemories(context.Context, principal, int, int) ([]translationMemory, int, error)
	getMemory(context.Context, principal, string) (translationMemory, error)
	listMemoryEntries(context.Context, principal, string, memoryEntryFilters) ([]memoryEntry, int, error)
	createMemoryEntry(context.Context, principal, string, memoryEntryCreate) (memoryEntry, bool, error)
	deleteMemoryEntry(context.Context, principal, string, string) error
	exportBilingualRows(context.Context, principal, string, bilingualExportQuery) ([]editor_export.Row, error)
	importBilingualRows(context.Context, principal, string, bilingualImportInput) (bilingualImportCounts, error)
	listJobs(context.Context, principal, jobFilters) ([]job, int, error)
	getJob(context.Context, principal, string) (job, error)
	latestJob(context.Context, principal, string, string) (job, error)
	jobAnalysis(context.Context, principal, string, string) (jobAnalysis, error)
	updateJob(context.Context, principal, string, jobPatch) (job, error)
	updateProject(context.Context, principal, string, projectPatch) (project, error)
	upsertStrings(context.Context, principal, string, []stringUpsert) (stringBatchResult, error)
	exportMemoryEntries(context.Context, principal, string, memoryExportQuery) (interchangeFile, error)
	importMemoryEntries(context.Context, principal, string, memoryImportInput) (memoryImportResult, error)
	exportGlossary(context.Context, principal, string, string) (interchangeFile, error)
	queueGlossaryImport(context.Context, principal, string, glossaryImportInput) (glossaryImportReport, error)
	getGlossaryImportReport(context.Context, principal, string, string) (glossaryImportReport, error)
	bulkUpdateStrings(context.Context, principal, string, stringBulkUpdate) (int, error)
	reviewTranslations(context.Context, principal, string, stringSelector, []string, reviewChange) (int, error)
	listJobStrings(context.Context, principal, string, int, int) ([]translationString, int, error)
	addJobStrings(context.Context, principal, string, stringSelector) (int, error)
	removeJobStrings(context.Context, principal, string, stringSelector) (int, error)
	jobLocales(context.Context, principal, string) ([]jobLocaleProgress, error)
	addJobLocale(context.Context, principal, string, string) ([]jobLocaleProgress, error)
	removeJobLocale(context.Context, principal, string, string) ([]jobLocaleProgress, error)
	listProjectTemplates(context.Context, principal) ([]projecttemplate.Template, error)
	getProjectTemplate(context.Context, principal, string) (projecttemplate.Template, error)
	createProjectTemplate(context.Context, principal, projecttemplate.Body, *string) (projecttemplate.Template, error)
	updateProjectTemplate(context.Context, principal, string, projecttemplate.Body) (projecttemplate.Template, error)
	deleteProjectTemplate(context.Context, principal, string) error
	createProject(context.Context, principal, projectCreate) (project, error)
	listCustomFields(context.Context, principal) ([]customfield.Field, error)
	getCustomField(context.Context, principal, string) (customfield.Field, error)
	createCustomField(context.Context, principal, customfield.CreateInput) (customfield.Field, error)
	updateCustomField(context.Context, principal, string, customfield.UpdateInput) (customfield.Field, error)
	deleteCustomField(context.Context, principal, string) error
	getProjectCustomFields(context.Context, principal, string) ([]customfield.Value, error)
	setProjectCustomFields(context.Context, principal, string, map[string]json.RawMessage) ([]customfield.Value, error)
	getJobCustomFields(context.Context, principal, string) ([]customfield.Value, error)
	setJobCustomFields(context.Context, principal, string, map[string]json.RawMessage) ([]customfield.Value, error)
	checkJobCustomFields(context.Context, principal, map[string]json.RawMessage) error
	missingStringKeys(context.Context, principal, string, []string) ([]string, error)
	bulkUpdateJobs(context.Context, principal, []string, jobPatch) ([]job, error)
	createJob(context.Context, principal, jobCreate, *jobIdempotency) (createdJobResult, bool, error)
	uploadSourceFile(context.Context, principal, sourceUpload) (uploadedSourceFile, error)
	openStoredFile(context.Context, principal, string) (storedFileDownload, error)
	completeJob(context.Context, principal, string) (job, error)
	cancelJob(context.Context, principal, string) (job, error)
	cancelJobWithLater(context.Context, principal, string) (job, error)
	claimJob(context.Context, principal, string) (job, error)
	releaseJob(context.Context, principal, string) (job, error)
	listSourceFiles(context.Context, principal, string, sourceFileFilters) ([]projectSourceFile, int, error)
	getSourceFile(context.Context, principal, string, string) (projectSourceFile, error)
	moveSourceFile(context.Context, principal, string, string, string) (projectSourceFile, error)
	deleteSourceFile(context.Context, principal, string, string) error
	listProjectContentSyncs(context.Context, principal, string) ([]projectContentSync, error)
	getProjectQASettings(context.Context, principal, string) (projectQASettings, error)
	listQARuns(context.Context, principal, string, int, int) ([]qaRun, int, error)
	getQARun(context.Context, principal, string, string) (qaRun, error)
	listQAFindings(context.Context, principal, string, qaFindingFilters) ([]qaFinding, int, string, error)
	deleteProject(context.Context, principal, string) error
	listScreenshotMarkers(context.Context, principal, string, string) ([]screenshotMarker, error)
	listStringMetadataKeys(context.Context, principal, string) ([]stringMetadataKey, error)
	listWebhookEndpoints(context.Context, principal) ([]webhookEndpoint, error)
	createWebhookEndpoint(context.Context, principal, webhookCreate) (createdWebhookEndpoint, error)
	updateWebhookEndpoint(context.Context, principal, string, webhookPatch) (webhookEndpoint, error)
	deleteWebhookEndpoint(context.Context, principal, string) error
	rotateWebhookEndpointSecret(context.Context, principal, string, time.Duration) (rotatedWebhookSecret, error)
	listWebhookDeliveries(context.Context, principal, string, int, int) ([]webhookDelivery, int, error)
	redeliverWebhookDelivery(context.Context, principal, string, string) (webhookDelivery, error)
	listScreenshots(context.Context, principal, string, screenshotFilters) ([]screenshot, int, error)
	getScreenshot(context.Context, principal, string, string) (screenshot, error)
	createScreenshot(context.Context, principal, string, screenshotCreate) (screenshotCreateResult, error)
	finalizeScreenshot(context.Context, principal, string, string, screenshotFinalize) (screenshot, error)
	deleteScreenshot(context.Context, principal, string, string) error
	createScreenshotReplacement(context.Context, principal, string, string, screenshotReplacementCreate) (screenshotReplacementCreateResult, error)
	finalizeScreenshotReplacement(context.Context, principal, string, string, string, screenshotReplacementFinalize) (screenshotReplacementResult, error)
	renameScreenshot(context.Context, principal, string, string, *string) (screenshot, error)
	createScreenshotMatch(context.Context, principal, string, string, screenshotMatchCreate) (screenshotMatch, error)
	getScreenshotMatch(context.Context, principal, string, string, string) (screenshotMatch, error)
	acceptScreenshotMarker(context.Context, principal, string, string, string) (screenshotMarker, error)
	screenshotCoverage(context.Context, principal, string, string) (screenshotCoverage, error)
	upsertScreenshotMarkers(context.Context, principal, string, string, []screenshotMarkerInput) ([]screenshotMarker, error)
	deleteScreenshotMarker(context.Context, principal, string, string, string) error
	storePreview(context.Context, principal, string, string, visualcapture.PreviewInput) (visualcapture.Preview, error)
	checkPreviews(context.Context, principal, string, string, []visualcapture.DigestCheck) ([]visualcapture.DigestCheckResult, error)
	listFigmaAttachments(context.Context, principal, string, figmaAttachmentFilters) ([]figmaAttachment, int, error)
	getFigmaAttachment(context.Context, principal, string, string) (figmaAttachment, error)
	createFigmaAttachment(context.Context, principal, string, string) (figmaAttachment, error)
	deleteFigmaAttachment(context.Context, principal, string, string) error
	listFigmaAttachmentStrings(context.Context, principal, string, string, int, int) ([]figmaAttachmentString, int, error)
	linkFigmaAttachmentStrings(context.Context, principal, string, string, stringSelector) (int, error)
	unlinkFigmaAttachmentStrings(context.Context, principal, string, string, stringSelector) (int, error)
	listProjectBranches(context.Context, principal, string) ([]nativeproject.BranchRecord, error)
	getProjectBranch(context.Context, principal, string, string) (nativeproject.BranchRecord, error)
	previewBranchMerge(context.Context, principal, string, string, *string) ([]nativeproject.MergeChange, error)
	mergeProjectBranch(context.Context, principal, string, string, branchMerge, string) (nativeproject.BranchRecord, *operations.Operation, error)
	startBranchMerge(ctx context.Context, actor principal, projectID, name string, merge branchMerge, idempotencyKey string) (operation operations.Operation, replayed bool, err error)
	getOperation(ctx context.Context, actor principal, id string) (operations.Operation, error)
	cancelOperation(ctx context.Context, actor principal, id string) (operations.Operation, error)
}

type postgresStore struct {
	pool *pgxpool.Pool
	// reads lets requests share counts of large lists; nil runs each request's own.
	reads *sharedReads
	// largeListRows replaces the constant of that name in tests; 0 keeps it.
	largeListRows int
	// objects and glossaryImports are optional; glossary imports need both. objects holds
	// every configured provider, Vercel Blob included, and writes uploads to the chosen one.
	objects         *objectstore.Registry
	glossaryImports glossaryImportQueue
	// matches queues automatic screenshot matching; nil disables matching and relocation.
	matches screenshotMatchQueue
	// operations queues slow requests of clients that prefer to poll; nil answers them when done.
	operations operations.Publisher
	// autumn checks the workspace's project limit; nil allows one project, as go-svc does.
	autumn *autumnClient
	// webhookSecrets mints encrypted signing secrets from the web app. Create and rotate
	// return webhook_secret_encryption_failed when it is nil.
	webhookSecrets webhookSecretMinter
}

// isWorkspaceOperator reports go-svc's org-wide glossary, memory, and project access roles.
func isWorkspaceOperator(actor principal) bool {
	return actor.Role == "admin" || actor.Role == "localization_manager"
}

// workspaceOperatorPredicate grants org-wide access from the actor's live WorkOS role (as
// go-svc does), not from organization_memberships.role, which can lag a demotion. The user must
// still have a membership row. The role is rendered as a SQL boolean literal rather than a bound
// parameter so every query that embeds it keeps its $1 organization / $2 user numbering; the
// literal comes from a Go bool, never from request input.
func workspaceOperatorPredicate(actor principal) string {
	if !isWorkspaceOperator(actor) {
		return "FALSE"
	}
	return `EXISTS (
	SELECT 1 FROM organization_memberships om
	WHERE om.organization_id = $1 AND om.user_id = $2
)`
}

// projectTeamMemberPredicate expects a `p` projects alias. Projects without a team belong to
// the default team, matching go-svc's project, glossary, and memory access rules.
const projectTeamMemberPredicate = `EXISTS (
	SELECT 1 FROM team_memberships tm JOIN teams t ON t.id = tm.team_id
	WHERE tm.user_id = $2 AND t.organization_id = $1
		AND (t.id = p.team_id OR (p.team_id IS NULL AND t.slug = 'default'))
)`

// accessibleProjectPredicate is full access to a project: org-wide, or through the owning team.
// It expects a `p` projects alias, $1 organization and $2 user. readableProjectPredicate also
// counts a project access grant (project-grants.go).
func accessibleProjectPredicate(actor principal) string {
	return `
	p.organization_id = $1
	AND (
		` + workspaceOperatorPredicate(actor) + `
		OR ` + projectTeamMemberPredicate + `
	)`
}

const projectColumns = `
	p.id, p.name, p.identifier, p.description, p.source,
	p.external_provider_kind, p.external_project_id, p.source_locale,
	p.target_locales, p.external_project_url, p.is_active,
	p.pretranslation_memory_threshold, p.pretranslation_confirm_exact_matches,
	p.pretranslation_lock_exact_matches, p.pretranslation_ai_fill,
	p.pretranslation_strict_terminology, p.pretranslation_memory_examples, p.locale_code_mapping,
	p.created_at, p.updated_at`

func (s *postgresStore) listProjects(ctx context.Context, actor principal, limit, offset int) ([]project, int, error) {
	var total int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM projects p WHERE `+readableProjectPredicate(actor),
		actor.OrganizationID, actor.UserID).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count projects: %w", err)
	}

	rows, err := s.pool.Query(ctx, `SELECT `+projectColumns+`
		FROM projects p
		WHERE `+readableProjectPredicate(actor)+`
		ORDER BY p.created_at DESC, p.id ASC
		LIMIT $3 OFFSET $4`, actor.OrganizationID, actor.UserID, limit, offset)
	if err != nil {
		return nil, 0, fmt.Errorf("list projects: %w", err)
	}
	defer rows.Close()

	projects := make([]project, 0)
	for rows.Next() {
		item, scanErr := scanProject(rows)
		if scanErr != nil {
			return nil, 0, scanErr
		}
		projects = append(projects, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, fmt.Errorf("iterate projects: %w", err)
	}
	return projects, total, nil
}

func (s *postgresStore) getProject(ctx context.Context, actor principal, projectID string) (project, error) {
	row := s.pool.QueryRow(ctx, `SELECT `+projectColumns+`
		FROM projects p
		WHERE `+readableProjectPredicate(actor)+` AND p.id = $3`,
		actor.OrganizationID, actor.UserID, projectID)
	item, err := scanProject(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return project{}, errResourceNotFound
	}
	return item, err
}

type rowScanner interface{ Scan(...any) error }

func scanProject(row rowScanner) (project, error) {
	var item project
	var targetLocales []byte
	var pretranslation nativeproject.Pretranslation
	var localeCodeMapping []byte
	if err := row.Scan(
		&item.ID, &item.Name, &item.Identifier, &item.Description, &item.Source,
		&item.ExternalProviderKind, &item.ExternalProjectID, &item.SourceLocale,
		&targetLocales, &item.ExternalProjectURL, &item.Active,
		&pretranslation.MemoryThreshold, &pretranslation.ConfirmExactMatches,
		&pretranslation.LockExactMatches, &pretranslation.AIFill, &pretranslation.StrictTerminology,
		&pretranslation.MemoryExamples,
		&localeCodeMapping, &item.CreatedAt, &item.UpdatedAt,
	); err != nil {
		return project{}, err
	}
	if item.Source == "native" {
		item.Pretranslation = &pretranslation
	}
	if err := json.Unmarshal(targetLocales, &item.TargetLocales); err != nil {
		return project{}, fmt.Errorf("decode project target locales: %w", err)
	}
	if item.TargetLocales == nil {
		item.TargetLocales = []string{}
	}
	if len(localeCodeMapping) > 0 {
		if err := json.Unmarshal(localeCodeMapping, &item.LocaleCodeMapping); err != nil {
			return project{}, fmt.Errorf("decode project locale code mapping: %w", err)
		}
	}
	if item.LocaleCodeMapping == nil {
		item.LocaleCodeMapping = map[string]string{}
	}
	return item, nil
}

const queryFrom = `
	FROM issue_sheet_issues i
	JOIN projects p ON p.id = i.project_id
	LEFT JOIN project_translation_keys k ON k.id = i.translation_key_id
	LEFT JOIN issue_sheet_columns pc ON pc.project_id = i.project_id AND pc.key = 'priority'
	LEFT JOIN issue_sheet_row_values pv ON pv.issue_id = i.id AND pv.column_id = pc.id`

const queryColumns = `
	i.id, i.identifier, i.number, i.project_id, p.name,
	i.title, i.description, i.issue_type, i.status,
	i.target_locale, i.source_path, i.segment_id,
	i.link_kind, i.link_label, i.link_url, i.template_key,
	i.assignee_user_id, k.key, k.source_text,
	pv.value #>> '{}', i.created_at, i.updated_at, i.resolved_at`

func (s *postgresStore) listQueries(ctx context.Context, actor principal, filters queryFilters) ([]queryRecord, int, error) {
	where, args := buildQueryWhere(actor, filters)
	var total int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) `+queryFrom+` WHERE `+where, args...).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count queries: %w", err)
	}

	args = append(args, filters.Limit, filters.Offset)
	limitParam := len(args) - 1
	offsetParam := len(args)
	rows, err := s.pool.Query(ctx, `SELECT `+queryColumns+queryFrom+` WHERE `+where+buildQueryOrder(filters)+
		fmt.Sprintf(" LIMIT $%d OFFSET $%d", limitParam, offsetParam), args...)
	if err != nil {
		return nil, 0, fmt.Errorf("list queries: %w", err)
	}
	defer rows.Close()

	records := make([]queryRecord, 0)
	for rows.Next() {
		item, scanErr := scanQuery(rows)
		if scanErr != nil {
			return nil, 0, scanErr
		}
		records = append(records, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, fmt.Errorf("iterate queries: %w", err)
	}
	return records, total, nil
}

func (s *postgresStore) getQuery(ctx context.Context, actor principal, queryID string) (queryRecord, error) {
	row := s.pool.QueryRow(ctx, `SELECT `+queryColumns+queryFrom+`
		WHERE `+accessibleProjectPredicate(actor)+` AND (i.id::text = $3 OR i.identifier = $3)`,
		actor.OrganizationID, actor.UserID, queryID)
	item, err := scanQuery(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return queryRecord{}, errResourceNotFound
	}
	return item, err
}

func scanQuery(row rowScanner) (queryRecord, error) {
	var item queryRecord
	if err := row.Scan(
		&item.ID, &item.Identifier, &item.Number, &item.ProjectID, &item.ProjectName,
		&item.Title, &item.Description, &item.IssueType, &item.Status,
		&item.TargetLocale, &item.SourcePath, &item.SegmentID,
		&item.LinkKind, &item.LinkLabel, &item.LinkURL, &item.TemplateKey,
		&item.AssigneeUserID, &item.Key, &item.SourceText,
		&item.Priority, &item.CreatedAt, &item.UpdatedAt, &item.ResolvedAt,
	); err != nil {
		return queryRecord{}, err
	}
	return item, nil
}

func buildQueryWhere(actor principal, filters queryFilters) (string, []any) {
	conditions := []string{accessibleProjectPredicate(actor)}
	args := []any{actor.OrganizationID, actor.UserID}
	add := func(condition string, value any) {
		args = append(args, value)
		placeholder := fmt.Sprintf("$%d", len(args))
		conditions = append(conditions, strings.ReplaceAll(condition, "?", placeholder))
	}
	if filters.ProjectID != "" {
		add("i.project_id = ?", filters.ProjectID)
	}
	if filters.Status != "" && filters.Status != "all" {
		add("i.status = ?", filters.Status)
	}
	if filters.IssueType != "" && filters.IssueType != "all" {
		add("i.issue_type = ?", filters.IssueType)
	}
	if filters.Priority != "" {
		add("pv.value #>> '{}' = ?", filters.Priority)
	}
	if filters.Locale != "" {
		add(queries.InLanguageSQL("?"), filters.Locale)
	}
	switch filters.Assignee {
	case "me":
		conditions = append(conditions, "i.assignee_user_id = $2")
	case "unassigned":
		conditions = append(conditions, "i.assignee_user_id IS NULL")
	case "":
	default:
		add("i.assignee_user_id = ?", filters.Assignee)
	}
	if filters.Search != "" {
		add(`(i.identifier ILIKE ? ESCAPE '\' OR i.title ILIKE ? ESCAPE '\' OR i.description ILIKE ? ESCAPE '\'
			OR i.source_path ILIKE ? ESCAPE '\' OR p.name ILIKE ? ESCAPE '\')`, escapeLikeContains(filters.Search))
	}
	return strings.Join(conditions, " AND "), args
}

func buildQueryOrder(filters queryFilters) string {
	direction := "DESC"
	if filters.SortDir == "asc" {
		direction = "ASC"
	}
	column := "i.updated_at"
	switch filters.Sort {
	case "created_at":
		column = "i.created_at"
	case "priority":
		column = "CASE pv.value #>> '{}' WHEN 'P0' THEN 0 WHEN 'P1' THEN 1 WHEN 'P2' THEN 2 ELSE 3 END"
	case "status":
		column = "CASE i.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'resolved' THEN 2 WHEN 'wont_fix' THEN 3 ELSE 4 END"
	}
	return " ORDER BY " + column + " " + direction + ", i.updated_at DESC, i.id ASC"
}
