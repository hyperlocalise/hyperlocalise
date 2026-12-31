package main

import (
	"archive/zip"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// The project Screenshots page: every ready screenshot of a project, with its binding
// counts, so the grid loads in one query whatever the project size.

const (
	visualContextLibraryDefaultLimit = 48
	visualContextLibraryMaxLimit     = 100
	visualContextLibraryMaxQueryLen  = 200
	// A zip streams each image from object storage; this caps one download's work.
	visualContextZipMaxScreenshots = 100
	visualContextZipTimeout        = 5 * time.Minute
)

var visualContextSources = map[string]struct{}{
	"upload":  {},
	"figma":   {},
	"api":     {},
	"capture": {},
}

// visualContextSourceSQL treats rows synced by the Figma plugin before the source column
// existed as Figma screenshots.
const visualContextSourceSQL = `case when s.figma_file_key is not null then 'figma' else s.source end`

type editorCatVisualContextLibraryCreator struct {
	ID   string  `json:"id"`
	Name *string `json:"name"`
}

type editorCatVisualContextLibraryProcess struct {
	ID     string `json:"id"`
	Status string `json:"status"`
}

type editorCatVisualContextLibraryScreenshot struct {
	ID       string  `json:"id"`
	Name     *string `json:"name"`
	Filename string  `json:"filename"`
	ImageURL string  `json:"imageUrl"`
	Width    *int    `json:"width"`
	Height   *int    `json:"height"`
	Source   string  `json:"source"`
	FigmaURL *string `json:"figmaUrl"`
	// BranchName is the version branch the screenshot belongs to; null on main.
	BranchName          *string                               `json:"branchName"`
	ManualBindingsCount int                                   `json:"manualBindingsCount"`
	AutoBindingsCount   int                                   `json:"autoBindingsCount"`
	ActiveMatchProcess  *editorCatVisualContextLibraryProcess `json:"activeMatchProcess"`
	CreatedBy           *editorCatVisualContextLibraryCreator `json:"createdBy"`
	CreatedAt           time.Time                             `json:"createdAt"`
	UpdatedAt           time.Time                             `json:"updatedAt"`
	objectLocation      string
	objectKey           string
	createdByID         *string
	createdByName       *string
	activeProcessID     *string
	activeProcessStatus *string
}

type editorCatVisualContextRenameBody struct {
	Name *string `json:"name"`
}

type editorCatVisualContextDownloadBody struct {
	ScreenshotIDs []string `json:"screenshotIds"`
}

// listProjectVisualContextScreenshots serves the project Screenshots page.
//
// Query: q (name, string key or source text), sort (newest, oldest, name, most_strings,
// fewest_strings), filter (unbound, auto_matches), source (upload, figma, api, capture),
// sourcePath (screenshots with a string from that file, on ?branch), branch, limit and offset.
// A version branch lists its own screenshots first, then main's.
func (api *editorCatAPI) listProjectVisualContextScreenshots(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	query := r.URL.Query()
	limit, err := parseEditorCatIntQuery(query, "limit", visualContextLibraryDefaultLimit, 1, visualContextLibraryMaxLimit)
	if err != nil {
		return nil, 0, err
	}
	offset, err := parseEditorCatIntQuery(query, "offset", 0, 0, 1_000_000)
	if err != nil {
		return nil, 0, err
	}
	args := []any{actor.OrganizationID, project.ID}
	arg := func(value any) string {
		args = append(args, value)
		return "$" + strconv.Itoa(len(args))
	}
	branch, err := api.resolveVisualContextBranch(r, actor, project)
	if err != nil {
		return nil, 0, err
	}
	conditions := []string{"s.organization_id=$1", "s.project_id=$2", "s.status='ready'"}
	branchOrder := ""
	if branch.id == nil {
		conditions = append(conditions, "s.branch_id is null")
	} else {
		conditions = append(conditions, "(s.branch_id is null or s.branch_id = "+arg(*branch.id)+"::uuid)")
		branchOrder = "(s.branch_id is null), "
	}

	if search := trimEditorCat(query.Get("q")); search != "" {
		if utf8.RuneCountInString(search) > visualContextLibraryMaxQueryLen {
			return nil, 0, editorCatFailure(400, "invalid_project_payload", "Search is too long")
		}
		pattern := arg("%" + escapeEditorCatIlike(search) + "%")
		conditions = append(conditions, fmt.Sprintf(`(
            coalesce(s.name, '') ilike %[1]s or s.filename ilike %[1]s
            or exists (
                select 1 from project_visual_context_bindings sb
                join project_translation_keys sk on sk.id = sb.translation_key_id
                where sb.screenshot_id = s.id and (sk.key ilike %[1]s or sk.source_text ilike %[1]s)
            ))`, pattern))
	}
	switch filter := trimEditorCat(query.Get("filter")); filter {
	case "":
	case "unbound":
		conditions = append(conditions, "coalesce(c.manual_count, 0) + coalesce(c.auto_count, 0) = 0")
	case "auto_matches":
		conditions = append(conditions, "coalesce(c.auto_count, 0) > 0")
	default:
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Unknown screenshot filter")
	}
	if source := trimEditorCat(query.Get("source")); source != "" {
		if _, ok := visualContextSources[source]; !ok {
			return nil, 0, editorCatFailure(400, "invalid_project_payload", "Unknown screenshot source")
		}
		conditions = append(conditions, visualContextSourceSQL+" = "+arg(source))
	}
	if sourcePath := trimEditorCat(query.Get("sourcePath")); sourcePath != "" && !isEditorCatAllFiles(sourcePath) {
		if len(sourcePath) > 2048 {
			return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
		}
		fileID, fileErr := api.sourceFileID(r, actor, project, sourcePath)
		if fileErr != nil {
			return nil, 0, fileErr
		}
		// Main's screenshots on a branch are bound to main's copy of the file.
		conditions = append(conditions, fmt.Sprintf(`exists (
            select 1 from project_visual_context_bindings fb
            join project_translation_keys fk on fk.id = fb.translation_key_id
            left join repository_source_files ff on ff.id = fk.repository_source_file_id
            where fb.screenshot_id = s.id and (fk.repository_source_file_id = %s
                or (s.branch_id is null and ff.source_path = %s and ff.branch_name = `+visualContextDefaultBranchSQL+`)))`,
			arg(fileID), arg(sourcePath)))
	}
	order, err := visualContextLibraryOrder(trimEditorCat(query.Get("sort")))
	if err != nil {
		return nil, 0, err
	}
	where := `
        where ` + strings.Join(conditions, " and ")
	var total int
	if err := api.Pool.QueryRow(r.Context(), `select count(*)::int `+visualContextLibraryScreenshotFromSQL+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	limitArg, offsetArg := arg(limit), arg(offset)
	screenshots, err := api.queryVisualContextLibraryScreenshots(r, where+`
        order by `+branchOrder+order+`
        limit `+limitArg+` offset `+offsetArg, args)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"screenshots": screenshots,
		"total":       total,
		"canManage":   actor.CanEdit(),
	}, http.StatusOK, nil
}

// visualContextLibraryScreenshotFromSQL is the project's screenshots (s) with their binding
// counts (c). $1 is the organization and $2 the project.
const visualContextLibraryScreenshotFromSQL = `
        from project_visual_context_screenshots s
        left join (
            select b.screenshot_id,
                   count(*) filter (where b.source = 'manual')::int as manual_count,
                   count(*) filter (where b.source = 'auto')::int as auto_count
            from project_visual_context_bindings b
            where b.organization_id=$1 and b.project_id=$2
            group by b.screenshot_id
        ) c on c.screenshot_id = s.id`

// queryVisualContextLibraryScreenshots reads the screenshots that tail (where, order by and
// limit) keeps, with links to their images.
func (api *editorCatAPI) queryVisualContextLibraryScreenshots(r *http.Request, tail string, args []any) ([]editorCatVisualContextLibraryScreenshot, error) {
	rows, err := api.Pool.Query(r.Context(), `
        select s.id, s.name, s.filename, s.object_location, s.object_key, s.width, s.height,
               `+visualContextSourceSQL+`, s.figma_url, br.name,
               coalesce(c.manual_count, 0), coalesce(c.auto_count, 0),
               p.id, p.status,
               u.id, nullif(trim(concat_ws(' ', u.first_name, u.last_name)), ''),
               s.created_at, s.updated_at
        `+visualContextLibraryScreenshotFromSQL+`
        left join lateral (
            select mp.id, mp.status from project_visual_context_match_processes mp
            where mp.screenshot_id = s.id and mp.status in ('queued', 'in_progress')
            order by mp.created_at desc
            limit 1
        ) p on true
        left join users u on u.id = s.created_by_user_id
        left join project_branches br on br.id = s.branch_id
        `+tail, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	screenshots := []editorCatVisualContextLibraryScreenshot{}
	for rows.Next() {
		var shot editorCatVisualContextLibraryScreenshot
		if err := rows.Scan(
			&shot.ID, &shot.Name, &shot.Filename, &shot.objectLocation, &shot.objectKey, &shot.Width, &shot.Height,
			&shot.Source, &shot.FigmaURL, &shot.BranchName, &shot.ManualBindingsCount, &shot.AutoBindingsCount,
			&shot.activeProcessID, &shot.activeProcessStatus,
			&shot.createdByID, &shot.createdByName,
			&shot.CreatedAt, &shot.UpdatedAt,
		); err != nil {
			return nil, err
		}
		if shot.activeProcessID != nil && shot.activeProcessStatus != nil {
			shot.ActiveMatchProcess = &editorCatVisualContextLibraryProcess{ID: *shot.activeProcessID, Status: *shot.activeProcessStatus}
		}
		if shot.createdByID != nil {
			shot.CreatedBy = &editorCatVisualContextLibraryCreator{ID: *shot.createdByID, Name: shot.createdByName}
		}
		screenshots = append(screenshots, shot)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for i := range screenshots {
		imageURL, signErr := api.signVisualContextDownload(r, screenshots[i].objectLocation, screenshots[i].objectKey)
		if signErr != nil {
			return nil, signErr
		}
		screenshots[i].ImageURL = imageURL
	}
	return screenshots, nil
}

func visualContextLibraryOrder(sort string) (string, error) {
	bound := "coalesce(c.manual_count, 0) + coalesce(c.auto_count, 0)"
	switch sort {
	case "", "newest":
		return "s.created_at desc, s.id", nil
	case "oldest":
		return "s.created_at asc, s.id", nil
	case "name":
		return "lower(coalesce(s.name, s.filename)) asc, s.created_at desc, s.id", nil
	case "most_strings":
		return bound + " desc, s.created_at desc, s.id", nil
	case "fewest_strings":
		return bound + " asc, s.created_at desc, s.id", nil
	default:
		return "", editorCatFailure(400, "invalid_project_payload", "Unknown screenshot sort")
	}
}

func (api *editorCatAPI) renameVisualContextScreenshot(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	if !actor.CanEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	screenshotID, err := parseEditorCatUUID(r.PathValue("screenshotId"))
	if err != nil {
		return nil, 0, err
	}
	var body editorCatVisualContextRenameBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	name := optionalTrimmedVisualContextName(body.Name)
	if name == nil {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Screenshot name is required")
	}
	tag, err := api.Pool.Exec(r.Context(), `
        update project_visual_context_screenshots
        set name=$4, updated_at=now()
        where id=$1 and organization_id=$2 and project_id=$3`,
		screenshotID, actor.OrganizationID, project.ID, *name,
	)
	if err != nil {
		return nil, 0, err
	}
	if tag.RowsAffected() == 0 {
		return nil, 0, editorCatFailure(404, "visual_context_screenshot_not_found", "Visual context screenshot not found")
	}
	return map[string]any{"screenshot": map[string]any{"id": screenshotID, "name": *name}}, http.StatusOK, nil
}

type visualContextZipEntry struct {
	id, name, filename, location, key string
}

// visualContextZipStream writes the zip straight from object storage to the response.
type visualContextZipStream struct {
	api     *editorCatAPI
	entries []visualContextZipEntry
}

func (api *editorCatAPI) downloadVisualContextScreenshots(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	if api.objects == nil {
		return nil, 0, editorCatFailure(503, "object_storage_unavailable", "Visual context object storage is unavailable")
	}
	var body editorCatVisualContextDownloadBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	if len(body.ScreenshotIDs) == 0 || len(body.ScreenshotIDs) > visualContextZipMaxScreenshots {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Download between 1 and 100 screenshots at a time")
	}
	ids := make([]string, 0, len(body.ScreenshotIDs))
	seen := make(map[string]struct{}, len(body.ScreenshotIDs))
	for _, raw := range body.ScreenshotIDs {
		id, err := parseEditorCatUUID(raw)
		if err != nil {
			return nil, 0, editorCatFailure(404, "visual_context_screenshot_not_found", "Visual context screenshot not found")
		}
		if _, dup := seen[id]; dup {
			continue
		}
		seen[id] = struct{}{}
		ids = append(ids, id)
	}
	rows, err := api.Pool.Query(r.Context(), `
        select id, coalesce(name, ''), filename, object_location, object_key
        from project_visual_context_screenshots
        where organization_id=$1 and project_id=$2 and status='ready' and id = any($3::uuid[])
        order by created_at desc, id`,
		actor.OrganizationID, project.ID, ids,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	entries := make([]visualContextZipEntry, 0, len(ids))
	for rows.Next() {
		var entry visualContextZipEntry
		if err := rows.Scan(&entry.id, &entry.name, &entry.filename, &entry.location, &entry.key); err != nil {
			return nil, 0, err
		}
		entries = append(entries, entry)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	if len(entries) != len(ids) {
		return nil, 0, editorCatFailure(404, "visual_context_screenshot_not_found", "Visual context screenshot not found")
	}
	return &visualContextZipStream{api: api, entries: entries}, http.StatusOK, nil
}

func (z *visualContextZipStream) writeEditorCatStream(w http.ResponseWriter, r *http.Request) {
	// The request context ends with editorCatRequestTimeout; a large zip needs longer.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), visualContextZipTimeout)
	defer cancel()
	if err := http.NewResponseController(w).SetWriteDeadline(time.Now().Add(visualContextZipTimeout)); err != nil && !errors.Is(err, http.ErrNotSupported) {
		slog.WarnContext(ctx, "visual_context_zip_deadline_failed", "error", err)
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", `attachment; filename="screenshots.zip"`)
	w.WriteHeader(http.StatusOK)
	archive := zip.NewWriter(w)
	names := make(map[string]struct{}, len(z.entries))
	for _, entry := range z.entries {
		if err := z.writeEntry(ctx, archive, entry, names); err != nil {
			// Headers are gone: stop and leave a truncated zip the client cannot open.
			slog.ErrorContext(ctx, "visual_context_zip_failed", "screenshot_id", entry.id, "error", err)
			return
		}
	}
	if err := archive.Close(); err != nil {
		slog.ErrorContext(ctx, "visual_context_zip_close_failed", "error", err)
	}
}

func (z *visualContextZipStream) writeEntry(ctx context.Context, archive *zip.Writer, entry visualContextZipEntry, names map[string]struct{}) error {
	store, err := z.api.objects.Resolve(entry.location)
	if err != nil {
		return err
	}
	body, _, err := store.Get(ctx, entry.key)
	if err != nil {
		return err
	}
	defer func() { _ = body.Close() }()
	// Images are already compressed; store them as they are.
	file, err := archive.CreateHeader(&zip.FileHeader{
		Name:     visualContextZipName(entry, names),
		Method:   zip.Store,
		Modified: time.Now().UTC(),
	})
	if err != nil {
		return err
	}
	_, err = io.Copy(file, io.LimitReader(body, visualContextMaxBytes+1))
	return err
}

// visualContextZipName names an entry after the screenshot, keeps the file's extension,
// and numbers repeats so no entry overwrites another.
func visualContextZipName(entry visualContextZipEntry, names map[string]struct{}) string {
	ext := path.Ext(entry.filename)
	base := strings.TrimSpace(entry.name)
	if base == "" {
		base = strings.TrimSuffix(entry.filename, ext)
	}
	base = strings.Map(func(r rune) rune {
		switch r {
		case '/', '\\', ':', '*', '?', '"', '<', '>', '|':
			return '_'
		}
		if r < 0x20 || r == 0x7f {
			return -1
		}
		return r
	}, base)
	base = strings.Trim(base, ". ")
	if base == "" {
		base = "screenshot"
	}
	base = truncateVisualContextRunes(base, 120)
	candidate := base + ext
	for n := 2; ; n++ {
		if _, taken := names[strings.ToLower(candidate)]; !taken {
			names[strings.ToLower(candidate)] = struct{}{}
			return candidate
		}
		candidate = fmt.Sprintf("%s (%d)%s", base, n, ext)
	}
}
