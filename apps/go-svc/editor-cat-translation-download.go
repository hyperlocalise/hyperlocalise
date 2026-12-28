package main

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"path"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentedit"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/srx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/jackc/pgx/v5"
)

func (api *editorCatAPI) registerProjectTranslationDownload(mux *http.ServeMux, verifier SessionVerifier) {
	pattern := "GET " + orgRoutePrefix + "/projects/{projectId}/files/translations/download"
	registerAuthenticated(mux, verifier, pattern, http.HandlerFunc(api.serveProjectTranslationDownload))
}

func (api *editorCatAPI) serveProjectTranslationDownload(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if api.Pool == nil {
		writeEditorCatError(w, r, "availability", editorCatFailure(503, "editor_unavailable", "Editor service unavailable"))
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), editorCatRequestTimeout)
	defer cancel()
	r = r.WithContext(ctx)

	claims, ok := ctx.Value(authContextKey{}).(AuthClaims)
	if !ok {
		writeEditorCatError(w, r, "auth", editorCatFailure(401, "unauthorized", "Authentication required"))
		return
	}
	actor, err := api.actorFor(ctx, claims, r.PathValue("organizationSlug"), true)
	if err != nil {
		writeEditorCatError(w, r, "resolve_actor", err)
		return
	}
	if !actor.CanRead() {
		writeEditorCatError(w, r, "forbidden", editorCatFailure(403, "forbidden", "Insufficient permissions"))
		return
	}
	project, err := api.OwnedProject(ctx, actor, r.PathValue("projectId"))
	if err != nil {
		writeEditorCatError(w, r, "resolve_project", err)
		return
	}
	sourcePath := strings.TrimSpace(r.URL.Query().Get("sourcePath"))
	targetLocale := strings.TrimSpace(r.URL.Query().Get("locale"))
	if sourcePath == "" || targetLocale == "" {
		writeEditorCatError(w, r, "query", editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload"))
		return
	}
	// The version branch to read the file from; empty means the default branch.
	branch := nativeproject.ResolveBranchName(r.URL.Query().Get("branch"))
	if !nativeproject.ValidBranchName(branch) {
		writeEditorCatError(w, r, "query", editorCatFailure(400, "invalid_branch_name", "Enter a valid branch name."))
		return
	}
	if err := api.requireEditorCatDownloadBranch(ctx, actor, project, branch); err != nil {
		writeEditorCatError(w, r, "resolve_branch", err)
		return
	}
	if !project.ViaTeam && !actor.HasOrgWideProjectAccess() {
		// Through grants only: the language must be one the grants share with them.
		scope, err := loadProjectGrantScope(ctx, api.Pool, actor.OrganizationID, actor.UserID, project.ID, actor.Role)
		if err != nil {
			writeEditorCatError(w, r, "resolve_grant_scope", err)
			return
		}
		if scope != nil && !scope.AllowsLocale(projectGrantRead, targetLocale) {
			writeEditorCatError(w, r, "grant_scope", editorCatFailure(403, "forbidden", "This language is not shared with you on this project"))
			return
		}
	}
	content, contentType, filename, overflow, err := api.buildEditorCatTranslationDownload(ctx, actor, project, sourcePath, branch, targetLocale)
	if err != nil {
		writeEditorCatError(w, r, "download", err)
		return
	}
	if content == nil {
		writeEditorCatError(w, r, "missing", editorCatFailure(404, "source_file_not_found", "Source file not found"))
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Disposition", `attachment; filename*=UTF-8''`+url.PathEscape(filename))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if len(overflow) > 0 {
		w.Header().Set("X-Hyperlocalise-Overflow-Keys", strings.Join(overflow, ","))
	}
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(content)
}

func (api *editorCatAPI) buildEditorCatTranslationDownload(
	ctx context.Context,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, branch, targetLocale string,
) (content []byte, contentType, filename string, overflow []string, err error) {
	ext := strings.ToLower(path.Ext(sourcePath))
	if ext == ".pdf" {
		return api.buildEditorCatPdfTranslationDownload(ctx, actor, project, sourcePath, branch, targetLocale)
	}
	if isOfficeTranslationSource(sourcePath) {
		return api.buildEditorCatOfficeTranslationDownload(ctx, actor, project, sourcePath, branch, targetLocale)
	}
	if ext == ".html" || ext == ".htm" {
		return api.buildEditorCatHtmlTranslationDownload(ctx, actor, project, sourcePath, branch, targetLocale)
	}
	if isEditorCatDocument(sourcePath) {
		return api.buildEditorCatDocumentTranslationDownload(ctx, actor, project, sourcePath, branch, targetLocale)
	}
	return api.buildEditorCatStringFileTranslationDownload(ctx, actor, project, sourcePath, branch, targetLocale)
}

// buildEditorCatStringFileTranslationDownload writes the translations of a string file, such as
// JSON, CSV or subtitles, into its source: untranslated strings keep their source text. Unlike the
// web app's download it leaves out source text edited in the project. A format with no writer
// here, such as a .lottie archive, has no download.
func (api *editorCatAPI) buildEditorCatStringFileTranslationDownload(
	ctx context.Context,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, branch, targetLocale string,
) ([]byte, string, string, []string, error) {
	sourceFileID, err := api.sourceFileIDFromQuery(ctx, actor, project, sourcePath, branch)
	if err != nil {
		return nil, "", "", nil, err
	}
	if sourceFileID == "" {
		return nil, "", "", nil, editorCatFailure(404, "source_file_not_found", "Source file not found")
	}
	values, loaded, err := api.loadEditorCatReadyTranslationValues(ctx, actor.OrganizationID, project.ID, sourceFileID, targetLocale)
	if err != nil {
		return nil, "", "", nil, err
	}
	if loaded == 0 {
		return nil, "", "", nil, nil
	}
	var storedFileID string
	err = api.Pool.QueryRow(ctx, `
        select v.stored_file_id
        from repository_source_file_versions v
        where v.organization_id=$1 and v.project_id=$2 and v.repository_source_file_id=$3
        order by v.created_at desc, v.id desc
        limit 1`, actor.OrganizationID, project.ID, sourceFileID).Scan(&storedFileID)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && storedFileID == "") {
		return nil, "", "", nil, editorCatFailure(404, "source_content_not_found", "Source content not found")
	}
	if err != nil {
		return nil, "", "", nil, err
	}
	template, _, _, err := api.readEditorCatStoredFileForProject(ctx, actor.OrganizationID, project.ID, storedFileID)
	if err != nil {
		return nil, "", "", nil, err
	}
	var out []byte
	switch strings.ToLower(path.Ext(sourcePath)) {
	case ".srt":
		out, err = translationfileparser.MarshalSubtitles(template, values, translationfileparser.SubtitleSRT)
	case ".vtt":
		out, err = translationfileparser.MarshalSubtitles(template, values, translationfileparser.SubtitleVTT)
	case ".sbv":
		out, err = translationfileparser.MarshalSubtitles(template, values, translationfileparser.SubtitleSBV)
	default:
		out, _, err = translationfileparser.MarshalTargetFromSourceWithOptions(
			sourcePath, template, values, project.SourceLocale, targetLocale, translationfileparser.TargetFromSourceOptions{},
		)
	}
	if errors.Is(err, translationfileparser.ErrTargetFormatUnsupported) {
		return nil, "", "", nil, editorCatFailure(404, "translation_file_unavailable", "This file type has no download here")
	}
	if err != nil {
		return nil, "", "", nil, editorCatFailure(500, "translation_export_failed", "Could not write translations into the file.")
	}
	return out, "text/plain; charset=utf-8", path.Base(sourcePath), nil, nil
}

// buildEditorCatDocumentTranslationDownload follows the web app's download of a Markdown, MDX,
// AsciiDoc or plain text file. The translated copy saved for the language wins until strings
// change after it and translate the whole document; then the strings are written into the source,
// and untranslated paragraphs keep their source text. The editor's preview loads this route.
func (api *editorCatAPI) buildEditorCatDocumentTranslationDownload(
	ctx context.Context,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, branch, targetLocale string,
) ([]byte, string, string, []string, error) {
	sourceFileID, err := api.sourceFileIDFromQuery(ctx, actor, project, sourcePath, branch)
	if err != nil {
		return nil, "", "", nil, err
	}
	if sourceFileID == "" {
		return nil, "", "", nil, editorCatFailure(404, "source_file_not_found", "Source file not found")
	}
	filename := path.Base(sourcePath)
	contentType := editorCatDocumentContentType(sourcePath)
	saved, err := api.loadEditorCatSavedTargetFile(ctx, actor, project, sourcePath, targetLocale)
	if err != nil {
		return nil, "", "", nil, err
	}
	if saved != nil {
		stringsWin, err := api.editorCatDocumentStringsWin(ctx, actor.OrganizationID, project.ID, sourceFileID, targetLocale, saved.savedAt)
		if err != nil {
			return nil, "", "", nil, err
		}
		if !stringsWin {
			return saved.content, contentType, filename, nil, nil
		}
	}
	values, loaded, err := api.loadEditorCatReadyTranslationValues(ctx, actor.OrganizationID, project.ID, sourceFileID, targetLocale)
	if err != nil {
		return nil, "", "", nil, err
	}
	if loaded == 0 {
		if saved == nil {
			return nil, "", "", nil, nil
		}
		return saved.content, contentType, filename, nil, nil
	}
	var storedFileID string
	err = api.Pool.QueryRow(ctx, `
        select v.stored_file_id
        from repository_source_file_versions v
        where v.organization_id=$1 and v.project_id=$2 and v.repository_source_file_id=$3
        order by v.created_at desc, v.id desc
        limit 1`, actor.OrganizationID, project.ID, sourceFileID).Scan(&storedFileID)
	if errors.Is(err, pgx.ErrNoRows) || storedFileID == "" {
		return nil, "", "", nil, editorCatFailure(404, "source_content_not_found", "Source content not found")
	}
	if err != nil {
		return nil, "", "", nil, err
	}
	template, _, _, err := api.readEditorCatStoredFileForProject(ctx, actor.OrganizationID, project.ID, storedFileID)
	if err != nil {
		return nil, "", "", nil, err
	}
	out, err := renderEditorCatDocument(filename, template, values, targetLocale)
	if err != nil {
		return nil, "", "", nil, err
	}
	return out, contentType, filename, nil, nil
}

func editorCatDocumentContentType(sourcePath string) string {
	switch {
	case isEditorCatAsciiDoc(sourcePath):
		return "text/asciidoc; charset=utf-8"
	case translationfileparser.IsPlainTextDocumentExtension(sourcePath):
		return "text/plain; charset=utf-8"
	default:
		return "text/markdown; charset=utf-8"
	}
}

// renderEditorCatDocument writes values into a document's template; the extension of filename
// picks the writer.
func renderEditorCatDocument(filename string, template []byte, values map[string]string, targetLocale string) ([]byte, error) {
	if translationfileparser.IsPlainTextDocumentExtension(filename) {
		return translationfileparser.MarshalPlainText(template, values), nil
	}
	out, _, err := translationfileparser.MarshalTargetFromSourceWithOptions(
		filename, template, values, "", targetLocale, translationfileparser.TargetFromSourceOptions{},
	)
	if err != nil {
		return nil, editorCatFailure(500, "markup_export_failed", "Could not write translations into the document.")
	}
	return out, nil
}

// editorCatSavedTargetFile is the translated copy of a whole file saved for a language.
type editorCatSavedTargetFile struct {
	content []byte
	savedAt time.Time
}

// loadEditorCatSavedTargetFile reads the translated copy of a whole file saved for a
// language, or nil when there is none.
func (api *editorCatAPI) loadEditorCatSavedTargetFile(
	ctx context.Context,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, targetLocale string,
) (*editorCatSavedTargetFile, error) {
	var storedFileID string
	var savedAt time.Time
	err := api.Pool.QueryRow(ctx, `
        select v.stored_file_id, f.created_at
        from project_image_variants v
        join stored_files f on f.id=v.stored_file_id and f.organization_id=v.organization_id
        where v.organization_id=$1 and v.project_id=$2 and v.source_path=$3 and v.target_locale=$4
        limit 1`, actor.OrganizationID, project.ID, sourcePath, targetLocale).Scan(&storedFileID, &savedAt)
	if errors.Is(err, pgx.ErrNoRows) || storedFileID == "" {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	content, _, _, err := api.readEditorCatStoredFileForProject(ctx, actor.OrganizationID, project.ID, storedFileID)
	if err != nil {
		return nil, err
	}
	return &editorCatSavedTargetFile{content: content, savedAt: savedAt}, nil
}

// editorCatDocumentStringsWin reports whether a document's strings should replace the copy
// saved at savedAt, as in the web download (documentStringsChangedSince and
// documentStringsCoverDocument): a string changed after it, and every visible string has a
// translation that is not rejected. A copy translated as a whole leaves strings untranslated,
// and a page written from them would put the source back there.
func (api *editorCatAPI) editorCatDocumentStringsWin(ctx context.Context, organizationID, projectID, sourceFileID, targetLocale string, savedAt time.Time) (bool, error) {
	var changed bool
	var keyCount, translatedCount int
	err := api.Pool.QueryRow(ctx, `
        select
          exists (
            select 1 from project_translations t
            join project_translation_keys k on k.id=t.translation_key_id
            where t.organization_id=$1 and t.project_id=$2 and t.target_locale=$4
              and k.repository_source_file_id=$3
              and date_trunc('milliseconds', t.updated_at) > date_trunc('milliseconds', $5::timestamptz)
          ),
          count(k.id)::int,
          count(t.id)::int
        from project_translation_keys k
        left join project_translations t
          on t.translation_key_id=k.id and t.organization_id=$1 and t.project_id=$2 and t.target_locale=$4
          and btrim(t.text) <> '' and t.status is distinct from 'rejected'
        where k.organization_id=$1 and k.project_id=$2 and k.repository_source_file_id=$3
          and k.is_hidden=false`, organizationID, projectID, sourceFileID, targetLocale, savedAt).Scan(&changed, &keyCount, &translatedCount)
	if err != nil {
		return false, err
	}
	return changed && keyCount > 0 && translatedCount == keyCount, nil
}

func (api *editorCatAPI) buildEditorCatHtmlTranslationDownload(
	ctx context.Context,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, branch, targetLocale string,
) ([]byte, string, string, []string, error) {
	sourceFileID, err := api.sourceFileIDFromQuery(ctx, actor, project, sourcePath, branch)
	if err != nil {
		return nil, "", "", nil, err
	}
	if sourceFileID == "" {
		return nil, "", "", nil, editorCatFailure(404, "source_file_not_found", "Source file not found")
	}
	values, loaded, err := api.loadEditorCatReadyTranslationValues(ctx, actor.OrganizationID, project.ID, sourceFileID, targetLocale)
	if err != nil {
		return nil, "", "", nil, err
	}
	if loaded == 0 {
		return nil, "", "", nil, nil
	}
	var storedFileID string
	err = api.Pool.QueryRow(ctx, `
        select v.stored_file_id
        from repository_source_file_versions v
        where v.organization_id=$1 and v.project_id=$2 and v.repository_source_file_id=$3
        order by v.created_at desc, v.id desc
        limit 1`, actor.OrganizationID, project.ID, sourceFileID).Scan(&storedFileID)
	if errors.Is(err, pgx.ErrNoRows) || storedFileID == "" {
		return nil, "", "", nil, editorCatFailure(404, "source_content_not_found", "Source content not found")
	}
	if err != nil {
		return nil, "", "", nil, err
	}
	template, _, _, err := api.readEditorCatStoredFileForProject(ctx, actor.OrganizationID, project.ID, storedFileID)
	if err != nil {
		return nil, "", "", nil, err
	}
	importOpts, err := api.loadEditorCatImportOptions(ctx, actor.OrganizationID, project.ID, sourceFileID)
	if err != nil {
		return nil, "", "", nil, err
	}
	out, _ := translationfileparser.MarshalHTMLWithOptions(template, values, importOpts.HTML)
	out = translationfileparser.SetHTMLDocumentLanguage(out, targetLocale)
	ext := ".html"
	if strings.HasSuffix(strings.ToLower(sourcePath), ".htm") {
		ext = ".htm"
	}
	return out, "text/html; charset=utf-8", officeDownloadFilename(sourcePath, ext), nil, nil
}

func (api *editorCatAPI) buildEditorCatOfficeTranslationDownload(
	ctx context.Context,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, branch, targetLocale string,
) ([]byte, string, string, []string, error) {
	sourceFileID, err := api.sourceFileIDFromQuery(ctx, actor, project, sourcePath, branch)
	if err != nil {
		return nil, "", "", nil, err
	}
	if sourceFileID == "" {
		return nil, "", "", nil, editorCatFailure(404, "source_file_not_found", "Source file not found")
	}
	values, loaded, err := api.loadEditorCatReadyTranslationValues(ctx, actor.OrganizationID, project.ID, sourceFileID, targetLocale)
	if err != nil {
		return nil, "", "", nil, err
	}
	if loaded == 0 {
		return nil, "", "", nil, nil
	}
	var storedFileID string
	err = api.Pool.QueryRow(ctx, `
        select v.stored_file_id
        from repository_source_file_versions v
        where v.organization_id=$1 and v.project_id=$2 and v.repository_source_file_id=$3
        order by v.created_at desc, v.id desc
        limit 1`, actor.OrganizationID, project.ID, sourceFileID).Scan(&storedFileID)
	if errors.Is(err, pgx.ErrNoRows) || storedFileID == "" {
		return nil, "", "", nil, editorCatFailure(404, "source_content_not_found", "Source content not found")
	}
	if err != nil {
		return nil, "", "", nil, err
	}
	template, _, _, err := api.readEditorCatStoredFileForProject(ctx, actor.OrganizationID, project.ID, storedFileID)
	if err != nil {
		return nil, "", "", nil, err
	}
	ext := strings.ToLower(path.Ext(sourcePath))
	var out []byte
	switch ext {
	case ".docx":
		out, err = translationfileparser.MarshalDOCXForLocale(template, values, targetLocale)
		if err != nil {
			return nil, "", "", nil, editorCatFailure(500, "office_export_failed", "Could not write translations into the Office file.")
		}
		return out, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", officeDownloadFilename(sourcePath, ".docx"), nil, nil
	case ".pptx":
		out, err = translationfileparser.MarshalPPTXForLocale(template, values, targetLocale)
		if err != nil {
			return nil, "", "", nil, editorCatFailure(500, "office_export_failed", "Could not write translations into the Office file.")
		}
		return out, "application/vnd.openxmlformats-officedocument.presentationml.presentation", officeDownloadFilename(sourcePath, ".pptx"), nil, nil
	case ".xlsx", ".xls":
		excelOptions, err := api.loadEditorCatExcelImportOptions(ctx, actor.OrganizationID, project.ID, sourceFileID)
		if err != nil {
			return nil, "", "", nil, err
		}
		out, err = translationfileparser.MarshalXLSXWithOptions(template, values, project.SourceLocale, targetLocale, excelOptions)
		if err != nil {
			return nil, "", "", nil, editorCatFailure(500, "xlsx_export_failed", "Could not write translations into the Excel workbook.")
		}
		return out, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", officeDownloadFilename(sourcePath, ".xlsx"), nil, nil
	default:
		return nil, "", "", nil, nil
	}
}

func (api *editorCatAPI) buildEditorCatPdfTranslationDownload(
	ctx context.Context,
	actor editorCatActor,
	project editorCatProject,
	sourcePath, branch, targetLocale string,
) ([]byte, string, string, []string, error) {
	sourceFileID, err := api.sourceFileIDFromQuery(ctx, actor, project, sourcePath, branch)
	if err != nil {
		return nil, "", "", nil, err
	}
	if sourceFileID == "" {
		return nil, "", "", nil, editorCatFailure(404, "source_file_not_found", "Source file not found")
	}
	values, loaded, err := api.loadEditorCatReadyTranslationValues(ctx, actor.OrganizationID, project.ID, sourceFileID, targetLocale)
	if err != nil {
		return nil, "", "", nil, err
	}
	if loaded == 0 {
		return nil, "", "", nil, nil
	}
	var storedFileID string
	err = api.Pool.QueryRow(ctx, `
        select v.stored_file_id
        from repository_source_file_versions v
        where v.organization_id=$1 and v.project_id=$2 and v.repository_source_file_id=$3
        order by v.created_at desc, v.id desc
        limit 1`, actor.OrganizationID, project.ID, sourceFileID).Scan(&storedFileID)
	if errors.Is(err, pgx.ErrNoRows) || storedFileID == "" {
		return nil, "", "", nil, editorCatFailure(404, "source_content_not_found", "Source content not found")
	}
	if err != nil {
		return nil, "", "", nil, err
	}
	template, _, _, err := api.readEditorCatStoredFileForProject(ctx, actor.OrganizationID, project.ID, storedFileID)
	if err != nil {
		return nil, "", "", nil, err
	}
	scanText, err := api.loadScannedPDFText(ctx, actor.OrganizationID, storedFileID)
	if err != nil {
		return nil, "", "", nil, err
	}
	out, overflow, err := translationfileparser.MarshalPDFWithScanText(template, values, scanText)
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "script") {
			return nil, "", "", nil, editorCatFailure(422, "pdf_script_unsupported", "The target text uses a script this PDF export does not support.")
		}
		return nil, "", "", nil, editorCatFailure(500, "pdf_export_failed", "Could not write translations into the PDF.")
	}
	return out, "application/pdf", officeDownloadFilename(sourcePath, ".pdf"), overflow, nil
}

// loadScannedPDFText returns the text read from a scanned PDF by key, or nil for any other file.
func (api *editorCatAPI) loadScannedPDFText(ctx context.Context, organizationID, storedFileID string) (map[string]string, error) {
	var pages [][]string
	err := api.Pool.QueryRow(ctx, `
        select t.pages
        from scanned_pdf_texts t
        join stored_files f on f.organization_id=t.organization_id and f.sha256=t.sha256
        where f.id=$1 and f.organization_id=$2
        order by t.created_at, t.stored_file_id
        limit 1`, storedFileID, organizationID).Scan(&pages)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return translationfileparser.PDFScanEntries(pages), nil
}

func officeDownloadFilename(sourcePath, ext string) string {
	base := path.Base(sourcePath)
	dot := strings.LastIndexByte(base, '.')
	if dot > 0 {
		base = base[:dot]
	}
	return base + ext
}

func (api *editorCatAPI) loadEditorCatReadyTranslationValues(ctx context.Context, organizationID, projectID, sourceFileID, targetLocale string) (map[string]string, int, error) {
	rows, err := api.Pool.Query(ctx, `
        select k.key, k.source_text, k.hidden_by_sync_at is not null, t.text, t.status::text
        from project_translation_keys k
        left join project_translations t
          on t.translation_key_id=k.id and t.organization_id=$1 and t.project_id=$2 and t.target_locale=$4
        where k.organization_id=$1 and k.project_id=$2 and k.repository_source_file_id=$3
          and `+pluralFormAppliesSQL("k", "$4")+`
        order by k.key asc, k.id asc`, organizationID, projectID, sourceFileID, targetLocale)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	values := map[string]string{}
	// Source text of each sentence of a split segment, so its sentences join back.
	sourceSpans := map[string]string{}
	loaded := 0
	for rows.Next() {
		var key, sourceText string
		// The file no longer has this segment.
		var dropped bool
		var text, status *string
		if err := rows.Scan(&key, &sourceText, &dropped, &text, &status); err != nil {
			return nil, 0, err
		}
		loaded++
		_, _, isSpan := srx.SplitSpanKey(key)
		if dropped && (isSpan || segmentedit.IsJoinKey(key)) {
			// Folded back, it would replace its paragraph's current translation.
			continue
		}
		if isSpan {
			sourceSpans[key] = sourceText
		}
		if text == nil || strings.TrimSpace(*text) == "" {
			continue
		}
		if status != nil && *status == "rejected" {
			continue
		}
		values[key] = *text
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	// Writers take one value per paragraph: split and joined segments fold back into theirs.
	return segmentedit.ExpandValues(values, sourceSpans), loaded, nil
}

func (api *editorCatAPI) sourceFileIDFromQuery(ctx context.Context, actor editorCatActor, project editorCatProject, sourcePath, branch string) (string, error) {
	branch = nativeproject.ResolveBranchName(branch)
	var id string
	err := api.Pool.QueryRow(ctx, `
        select id from repository_source_files
        where organization_id=$1 and project_id=$2 and source_path=$3 and branch_name=$4
        limit 1`, actor.OrganizationID, project.ID, sourcePath, branch).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return id, err
}

// requireEditorCatDownloadBranch reports branch_not_found for a branch other than the
// default one that the project has no active version branch for. The default branch is
// always readable, as projects from before version branches have no row for it.
func (api *editorCatAPI) requireEditorCatDownloadBranch(ctx context.Context, actor editorCatActor, project editorCatProject, branch string) error {
	if branch == nativeproject.DefaultBranchName {
		return nil
	}
	var exists bool
	err := api.Pool.QueryRow(ctx, `
        select exists (
            select 1 from project_branches
            where organization_id=$1 and project_id=$2 and name=$3 and status='active'
        )`, actor.OrganizationID, project.ID, branch).Scan(&exists)
	if err != nil {
		return err
	}
	if !exists {
		return editorCatFailure(404, "branch_not_found", "Branch not found.")
	}
	return nil
}

func (api *editorCatAPI) loadEditorCatImportOptions(ctx context.Context, organizationID, projectID, sourceFileID string) (translationfileparser.ImportOptions, error) {
	var raw []byte
	err := api.Pool.QueryRow(ctx, `
        select f.import_settings
        from repository_source_files f
        where f.organization_id=$1 and f.project_id=$2 and f.id=$3`, organizationID, projectID, sourceFileID).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return translationfileparser.ImportOptions{}, nil
	}
	if err != nil {
		return translationfileparser.ImportOptions{}, err
	}
	opts, err := translationfileparser.ParseImportOptionsJSON(raw)
	if err != nil {
		return translationfileparser.ImportOptions{}, nil //nolint:nilerr // settings stored in an older shape read as none
	}
	return opts, nil
}

// loadEditorCatExcelImportOptions reads a source file's Excel import settings, which key its
// rows and map each locale to its column. Settings that do not decode are ignored, as
// ingest ignores them.
func (api *editorCatAPI) loadEditorCatExcelImportOptions(ctx context.Context, organizationID, projectID, sourceFileID string) (translationfileparser.ExcelImportOptions, error) {
	opts, err := api.loadEditorCatImportOptions(ctx, organizationID, projectID, sourceFileID)
	if err != nil {
		return translationfileparser.ExcelImportOptions{}, err
	}
	return opts.Excel, nil
}
