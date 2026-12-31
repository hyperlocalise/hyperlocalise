package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/jackc/pgx/v5"
)

// A file's settings: how its text is split (segmentation), its placeholder syntax (placeholder)
// and its import filters (import). New segmentation or import settings read the file's newest
// version again, which a workflow in the web app does.

const (
	fileSettingsSegmentation = "segmentation"
	fileSettingsPlaceholder  = "placeholder"
	fileSettingsImport       = "import"

	maxCustomSRXLength     = 500_000
	sourceIngestNotStarted = "source_ingest_queue_unavailable"
)

// errFileSettings is a settings value that does not fit its shape.
var errFileSettings = errors.New("invalid file settings")

func unknownFileSettingsKind() error {
	return projectFailure(http.StatusBadRequest, "invalid_request_body", "Unknown file settings kind")
}

func (api *projectAPI) fileSettingsGetHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID, err := api.accessibleWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	grants, err := api.projectGrants(ctx, actor, projectID)
	if err != nil {
		return nil, 0, err
	}
	if grants != nil && !grants.AllowsAny(projectGrantRead) {
		return nil, 0, projectGrantForbidden()
	}
	query := r.URL.Query()
	sourcePath, kind := nativejob.NormalizeSourcePath(query.Get("sourcePath")), query.Get("kind")
	if kind != fileSettingsSegmentation && kind != fileSettingsPlaceholder && kind != fileSettingsImport {
		return nil, 0, unknownFileSettingsKind()
	}
	branch := nativeproject.ResolveBranchName(query.Get("branch"))
	if kind == fileSettingsPlaceholder {
		settings, err := api.loadPlaceholderSettings(ctx, actor, projectID, sourcePath, branch)
		return map[string]any{"settings": settings}, http.StatusOK, err
	}
	column := "segmentation_settings"
	if kind == fileSettingsImport {
		column = "import_settings"
	}
	var raw []byte
	err = api.pool.QueryRow(ctx, `
        select `+column+` from repository_source_files
        where organization_id = $1 and project_id = $2 and source_path = $3 and branch_name = $4`,
		actor.organizationID, projectID, sourcePath, branch).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, projectFailure(http.StatusNotFound, "source_file_not_found", "Source file not found")
	}
	if err != nil {
		return nil, 0, fmt.Errorf("load file settings: %w", err)
	}
	if kind == fileSettingsImport {
		settings, err := parseImportSettings(raw)
		if err != nil {
			// Settings stored in an older shape read as none.
			settings, err = parseImportSettings([]byte(`{}`))
		}
		return map[string]any{"settings": settings}, http.StatusOK, err
	}
	return map[string]any{"settings": storedSegmentation(raw)}, http.StatusOK, nil
}

func (api *projectAPI) fileSettingsPatchHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	projectID, _, err := api.managedWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body struct {
		SourcePath string          `json:"sourcePath"`
		Kind       string          `json:"kind"`
		Branch     string          `json:"branch"`
		Settings   json.RawMessage `json:"settings"`
	}
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	sourcePath := normalizeWorkflowSourcePath(body.SourcePath)
	ctx := r.Context()
	if err := api.rejectProtectedFileSettings(r, actor, projectID, sourcePath); err != nil {
		return nil, 0, err
	}
	branch, err := api.writableProjectBranch(ctx, actor, projectID, body.Branch)
	if err != nil {
		return nil, 0, err
	}

	switch body.Kind {
	case fileSettingsPlaceholder:
		var settings struct {
			MessageFormat string `json:"messageFormat"`
		}
		if json.Unmarshal(body.Settings, &settings) != nil || !slices.Contains([]string{"auto", "icu", "i18next"}, settings.MessageFormat) {
			return nil, 0, projectFailure(http.StatusBadRequest, "invalid_request_body", "messageFormat is required")
		}
		// Only validation reads this, so the file is not read again.
		if _, err := api.pool.Exec(ctx, `
            update repository_source_files set message_format = $5, updated_at = now()
            where organization_id = $1 and project_id = $2 and source_path = $3 and branch_name = $4`,
			actor.organizationID, projectID, sourcePath, branch, settings.MessageFormat); err != nil {
			return nil, 0, fmt.Errorf("save file message format: %w", err)
		}
		saved, err := api.loadPlaceholderSettings(ctx, actor, projectID, sourcePath, branch)
		return map[string]any{"settings": saved}, http.StatusOK, err
	case fileSettingsSegmentation:
		settings, err := parseSegmentation(body.Settings)
		if err != nil {
			return nil, 0, projectFailure(http.StatusBadRequest, "invalid_request_body", "Invalid segmentation settings")
		}
		if settings.Enabled && !pathTakesSegmentation(sourcePath) {
			return nil, 0, projectFailure(http.StatusBadRequest, "unsupported_format", "Could not update segmentation")
		}
		if err := api.saveReadSettings(ctx, actor, projectID, sourcePath, branch, "segmentation_settings", settings); err != nil {
			return nil, 0, err
		}
		return map[string]any{"settings": settings}, http.StatusOK, nil
	case fileSettingsImport:
		settings, err := parseImportSettings(body.Settings)
		if err != nil {
			return nil, 0, projectFailure(http.StatusBadRequest, "invalid_request_body", "Invalid import settings")
		}
		if err := api.saveReadSettings(ctx, actor, projectID, sourcePath, branch, "import_settings", settings); err != nil {
			return nil, 0, err
		}
		return map[string]any{"settings": settings}, http.StatusOK, nil
	}
	return nil, 0, unknownFileSettingsKind()
}

// reingestVersion is a version put back to pending, with the state it had before.
type reingestVersion struct {
	id, state                   string
	ingestError, workflowRunID  *string
	ingestedAt, reingestRequest *time.Time
}

// saveReadSettings saves settings the file is read with, and has its newest version read again
// with them.
func (api *projectAPI) saveReadSettings(ctx context.Context, actor projectActor, projectID, sourcePath, branch, column string, settings any) error {
	encoded, err := json.Marshal(settings)
	if err != nil {
		return err
	}
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var fileID string
	var publishedVersionID *string
	err = tx.QueryRow(ctx, `
        update repository_source_files set `+column+` = $5::jsonb, updated_at = now()
        where organization_id = $1 and project_id = $2 and source_path = $3 and branch_name = $4
        returning id::text, reconciled_source_file_version_id::text`,
		actor.organizationID, projectID, sourcePath, branch, string(encoded)).Scan(&fileID, &publishedVersionID)
	if errors.Is(err, pgx.ErrNoRows) {
		return projectFailure(http.StatusBadRequest, "source_file_not_found", "Source file not found")
	}
	if err != nil {
		return fmt.Errorf("save file settings: %w", err)
	}
	version, err := requestReingest(ctx, tx, fileID, publishedVersionID)
	if err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit file settings: %w", err)
	}
	if version == nil {
		return nil
	}
	err = startSourceIngest(ctx, actor, projectID, version.id, false)
	if err == nil {
		return nil
	}
	slog.WarnContext(ctx, "source_reingest_start_failed",
		"organization_id", actor.organizationID, "source_file_version_id", version.id, "error", err)
	if !workflowNotStarted(err) {
		// The read may be running. A version still pending is picked up by the web app's sweep.
		return nil
	}
	if err := api.restoreIngestState(ctx, version); err != nil {
		return err
	}
	return projectFailure(http.StatusServiceUnavailable, sourceIngestNotStarted,
		"The settings were saved, but the file could not be read again with them. Save them again.")
}

// requestReingest puts a file's newest version back to pending, not the published one: when the
// newest upload failed under the old settings it is the one to read again. A read already under
// way started with the old settings, so this takes the version over from it and that run can no
// longer publish its strings. It returns nil for a file with no version.
func requestReingest(ctx context.Context, tx pgx.Tx, fileID string, publishedVersionID *string) (*reingestVersion, error) {
	var version reingestVersion
	err := tx.QueryRow(ctx, `
        select id::text, ingest_state::text, ingest_error, ingest_workflow_run_id, ingested_at, reingest_requested_at
        from repository_source_file_versions
        where repository_source_file_id = $1
        order by created_at desc, id desc
        limit 1
        for update`, fileID).Scan(&version.id, &version.state, &version.ingestError, &version.workflowRunID,
		&version.ingestedAt, &version.reingestRequest)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load newest file version: %w", err)
	}
	// A published version already ran its upload automations, so it is marked as read again and
	// they do not run twice. One that never finished reading has not, and runs them once it does.
	published := publishedVersionID != nil && *publishedVersionID == version.id
	if _, err := tx.Exec(ctx, `
        update repository_source_file_versions set ingest_state = 'pending', ingest_error = null,
            ingest_workflow_run_id = null, ingested_at = null,
            reingest_requested_at = case when $2 then now() end
        where id = $1`, version.id, published); err != nil {
		return nil, fmt.Errorf("request file reingest: %w", err)
	}
	return &version, nil
}

// restoreIngestState puts a version back as it was when nothing started to read it.
func (api *projectAPI) restoreIngestState(ctx context.Context, version *reingestVersion) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), jobFollowUpTimeout)
	defer cancel()
	if _, err := api.pool.Exec(ctx, `
        update repository_source_file_versions set ingest_state = $2::repository_source_file_ingest_state,
            ingest_error = $3, ingest_workflow_run_id = $4, ingested_at = $5, reingest_requested_at = $6
        where id = $1 and ingest_state = 'pending' and ingest_workflow_run_id is null`,
		version.id, version.state, version.ingestError, version.workflowRunID, version.ingestedAt, version.reingestRequest); err != nil {
		return fmt.Errorf("restore file ingest state: %w", err)
	}
	return nil
}

// loadPlaceholderSettings returns nil when there is no such file.
func (api *projectAPI) loadPlaceholderSettings(ctx context.Context, actor projectActor, projectID, sourcePath, branch string) (map[string]any, error) {
	var format string
	var filePatterns, projectPatterns []byte
	err := api.pool.QueryRow(ctx, `
        select f.message_format, f.placeholder_patterns, p.placeholder_patterns
        from repository_source_files f join projects p on p.id = f.project_id
        where f.organization_id = $1 and f.project_id = $2 and f.source_path = $3 and f.branch_name = $4`,
		actor.organizationID, projectID, sourcePath, branch).Scan(&format, &filePatterns, &projectPatterns)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load file placeholder settings: %w", err)
	}
	project := storedPlaceholderPatterns(projectPatterns)
	settings := map[string]any{
		"messageFormat": format, "placeholderPatterns": project,
		"filePlaceholderPatterns": nil, "projectPlaceholderPatterns": project,
	}
	if len(filePatterns) > 0 && string(filePatterns) != "null" {
		own := storedPlaceholderPatterns(filePatterns)
		settings["placeholderPatterns"], settings["filePlaceholderPatterns"] = own, own
	}
	return settings, nil
}

// storedPlaceholderPatterns reads a stored list leniently: anything that is not a pattern is
// dropped rather than refused (normalizePlaceholderPatterns in placeholder-patterns.ts).
func storedPlaceholderPatterns(raw []byte) []string {
	var values []any
	_ = json.Unmarshal(raw, &values)
	out := []string{}
	for _, value := range values {
		pattern, ok := value.(string)
		if !ok || strings.TrimSpace(pattern) == "" || slices.Contains(out, pattern) {
			continue
		}
		out = append(out, pattern)
		if len(out) == segmentvalidate.MaxCustomPlaceholderPatterns {
			break
		}
	}
	return out
}

// segmentationSettings is the web app's RepositorySourceFileSegmentationSettings.
type segmentationSettings struct {
	Enabled      bool    `json:"enabled"`
	Template     string  `json:"template"`
	CustomSRXXML *string `json:"customSrxXml"`
}

var segmentationTemplates = []string{"default", "html", "markdown", "custom"}

func parseSegmentation(raw json.RawMessage) (segmentationSettings, error) {
	var input struct {
		Enabled      *bool   `json:"enabled"`
		Template     string  `json:"template"`
		CustomSRXXML *string `json:"customSrxXml"`
	}
	if json.Unmarshal(raw, &input) != nil || input.Enabled == nil || !slices.Contains(segmentationTemplates, input.Template) {
		return segmentationSettings{}, errFileSettings
	}
	xml := stringFromPtr(input.CustomSRXXML)
	if utf16Length(xml) > maxCustomSRXLength {
		return segmentationSettings{}, errFileSettings
	}
	settings := segmentationSettings{Enabled: *input.Enabled, Template: input.Template}
	if settings.Enabled && settings.Template == "custom" {
		xml = strings.TrimSpace(xml)
		if !strings.HasPrefix(xml, "<") {
			return segmentationSettings{}, errFileSettings
		}
		settings.CustomSRXXML = &xml
	}
	return settings, nil
}

func storedSegmentation(raw []byte) segmentationSettings {
	var settings segmentationSettings
	if json.Unmarshal(raw, &settings) != nil {
		settings = segmentationSettings{}
	}
	if !slices.Contains(segmentationTemplates, settings.Template) {
		settings.Template = "default"
	}
	return settings
}

// segmentedExtensions are formats that come already split (format-supports.ts).
var segmentedExtensions = []string{
	".xlf", ".xlif", ".xliff", ".sdlxliff", ".mqxliff", ".mqxlz", ".po", ".pot", ".srt", ".vtt", ".sbv", ".xcstrings", ".stringsdict",
}

func pathTakesSegmentation(sourcePath string) bool {
	lower := strings.ToLower(strings.TrimSpace(sourcePath))
	return !slices.ContainsFunc(segmentedExtensions, func(extension string) bool { return strings.HasSuffix(lower, extension) })
}

var (
	htmlTagNamePattern  = regexp.MustCompile(`^[A-Za-z][0-9A-Za-z_-]*$`)
	htmlMetaNamePattern = regexp.MustCompile(`^[A-Za-z][0-9A-Za-z_:.\- ]*$`)
	excelLocalePattern  = regexp.MustCompile(`^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{1,8})*$`)
)

const (
	maxExcelColumnIndex = 255
	maxSkippedSheets    = 1000
	// Excel allows 31 characters, other apps more.
	maxSheetNameLength = 255
)

type fileImportSettings struct {
	HTML   htmlImportSettings   `json:"html"`
	JSON   jsonImportSettings   `json:"json"`
	Excel  excelImportSettings  `json:"excel"`
	Office officeImportSettings `json:"office,omitzero"`
}

type officeImportSettings struct {
	AltText bool `json:"altText,omitempty"`
}

type htmlImportSettings struct {
	ExcludedElements   []string `json:"excludedElements"`
	ExcludedAttributes []string `json:"excludedAttributes"`
	MetaNames          []string `json:"metaNames"`
	ICUSubfilter       bool     `json:"icuSubfilter"`
}

type jsonImportSettings struct {
	KeyPaths             []string `json:"keyPaths"`
	ExcludeKeyPaths      []string `json:"excludeKeyPaths"`
	ContextFields        []string `json:"contextFields"`
	CharacterLimitFields []string `json:"characterLimitFields"`
	HTMLSubfilter        bool     `json:"htmlSubfilter"`
	ICUSubfilter         bool     `json:"icuSubfilter"`
}

type excelImportSettings struct {
	FirstLineContainsHeader *bool                `json:"firstLineContainsHeader,omitempty"`
	Columns                 excelImportedColumns `json:"columns"`
	HeadersFooters          bool                 `json:"headersFooters,omitempty"`
	SkippedSheets           []string             `json:"skippedSheets,omitempty"`
}

type excelImportedColumns struct {
	Identifier *int           `json:"identifier,omitempty"`
	Source     *int           `json:"source,omitempty"`
	Context    *int           `json:"context,omitempty"`
	MaxLength  *int           `json:"maxLength,omitempty"`
	Targets    map[string]int `json:"targets,omitempty"`
}

// parseImportSettings checks import settings and fills in what they leave out, as
// repositorySourceFileImportSettingsSchema in source-file-import-settings-schema.ts does.
func parseImportSettings(raw []byte) (fileImportSettings, error) {
	var settings fileImportSettings
	if trimmed := strings.TrimSpace(string(raw)); !strings.HasPrefix(trimmed, "{") {
		return settings, errFileSettings
	}
	if err := json.Unmarshal(raw, &settings); err != nil {
		return fileImportSettings{}, errFileSettings
	}
	for _, list := range []struct {
		names               *[]string
		maxItems, maxLength int
		pattern             *regexp.Regexp
	}{
		{&settings.HTML.ExcludedElements, 20, 40, htmlTagNamePattern},
		{&settings.HTML.ExcludedAttributes, 20, 40, htmlTagNamePattern},
		{&settings.HTML.MetaNames, 20, 64, htmlMetaNamePattern},
		{&settings.JSON.KeyPaths, 50, 200, nil},
		{&settings.JSON.ExcludeKeyPaths, 50, 200, nil},
		{&settings.JSON.ContextFields, 10, 64, nil},
		{&settings.JSON.CharacterLimitFields, 10, 64, nil},
	} {
		if len(*list.names) > list.maxItems {
			return fileImportSettings{}, errFileSettings
		}
		names := make([]string, 0, len(*list.names))
		for _, name := range *list.names {
			name = strings.TrimSpace(name)
			if name == "" || utf16Length(name) > list.maxLength || (list.pattern != nil && !list.pattern.MatchString(name)) {
				return fileImportSettings{}, errFileSettings
			}
			names = append(names, name)
		}
		*list.names = names
	}
	columns := &settings.Excel.Columns
	for _, index := range []*int{columns.Identifier, columns.Source, columns.Context, columns.MaxLength} {
		if index != nil && (*index < 0 || *index > maxExcelColumnIndex) {
			return fileImportSettings{}, errFileSettings
		}
	}
	targets := make(map[string]int, len(columns.Targets))
	for locale, index := range columns.Targets {
		locale = strings.TrimSpace(locale)
		if len(locale) > 35 || !excelLocalePattern.MatchString(locale) || index < 0 || index > maxExcelColumnIndex {
			return fileImportSettings{}, errFileSettings
		}
		targets[locale] = index
	}
	columns.Targets = targets
	// A sheet's name can start or end with a space, so names are kept as they are.
	if len(settings.Excel.SkippedSheets) > maxSkippedSheets ||
		slices.ContainsFunc(settings.Excel.SkippedSheets, func(name string) bool { return name == "" || utf16Length(name) > maxSheetNameLength }) {
		return fileImportSettings{}, errFileSettings
	}
	return settings, nil
}
