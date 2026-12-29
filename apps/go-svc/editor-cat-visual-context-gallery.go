package main

import (
	"fmt"
	"net/http"
	"strings"
	"unicode/utf8"
)

// The Screenshots page's gallery: screenshots, HTML previews and videos in one list, sorted
// and paged together. A capture group is one screen (source instance and screen ID) with every
// size, theme and language it was captured at, and takes one place in the list. Its captures
// come from listVisualContextCaptures with screenId.

const (
	visualContextGalleryScreenshot = "screenshot"
	visualContextGalleryCapture    = "capture"
)

type editorCatVisualContextGalleryItem struct {
	// Type is screenshot or capture, and says which of the two fields is set.
	Type string `json:"type"`
	// Kind is image, html or video.
	Kind       string                                   `json:"kind"`
	Screenshot *editorCatVisualContextLibraryScreenshot `json:"screenshot,omitempty"`
	Capture    *editorCatVisualContextGalleryCapture    `json:"capture,omitempty"`
}

type editorCatVisualContextGalleryCapture struct {
	// Cover is the capture whose picture stands for the screen: one that works, on the branch,
	// in the default theme and the source language, at the widest size.
	Cover        editorCatVisualContextLibraryCapture `json:"cover"`
	CaptureCount int                                  `json:"captureCount"`
	Viewports    []editorCatVisualContextViewport     `json:"viewports"`
	Variants     []string                             `json:"variants"`
	Locales      []string                             `json:"locales"`
	// StringsCount is how many different strings the screen shows, in all its captures.
	StringsCount int `json:"stringsCount"`
	// ToReviewCount is how many strings found in its videos wait for a decision.
	ToReviewCount int `json:"toReviewCount"`
	// UnresolvedCount is how many places in the HTML need a string, in the capture with the most.
	// The sizes and languages of one screen show the same places.
	UnresolvedCount int `json:"unresolvedCount"`
	// RefusedCount is how many captures have a refused upload newer than what is shown.
	RefusedCount int `json:"refusedCount"`
}

type editorCatVisualContextGalleryCounts struct {
	All   int `json:"all"`
	Image int `json:"image"`
	HTML  int `json:"html"`
	Video int `json:"video"`
}

// editorCatVisualContextGalleryAttention is the work left in the branch's whole gallery,
// whatever the search and filters.
type editorCatVisualContextGalleryAttention struct {
	ToReviewCount   int `json:"toReviewCount"`
	ToReviewItems   int `json:"toReviewItems"`
	UnresolvedCount int `json:"unresolvedCount"`
	RefusedCount    int `json:"refusedCount"`
}

// visualContextGallerySource says whether screenshots or captures can have the source.
func visualContextGallerySource(source string) bool {
	if _, ok := visualContextSources[source]; ok {
		return true
	}
	_, ok := visualContextCaptureSources[source]
	return ok
}

func visualContextGalleryOrder(sort string) (string, error) {
	switch sort {
	case "", "newest":
		return "at desc, id", nil
	case "oldest":
		return "at asc, id", nil
	case "name":
		return "lower(name) asc, at desc, id", nil
	case "most_strings":
		return "strings desc, at desc, id", nil
	case "fewest_strings":
		return "strings asc, at desc, id", nil
	default:
		return "", editorCatFailure(400, "invalid_project_payload", "Unknown screenshot sort")
	}
}

// listVisualContextGallery serves `GET .../visual-context/library`.
//
// Query: kind (image, html, video), q (name, string key or source text), sort (newest, oldest,
// name, most_strings, fewest_strings), filter (unbound, auto_matches, needs_fix), source,
// sourcePath, branch, limit and offset. `counts` follows every filter but kind, so the kind
// tabs say what each would show. A version branch lists its own first, then main's.
func (api *editorCatAPI) listVisualContextGallery(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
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
	order, err := visualContextGalleryOrder(trimEditorCat(query.Get("sort")))
	if err != nil {
		return nil, 0, err
	}
	branch, err := api.resolveVisualContextBranch(r, actor, project)
	if err != nil {
		return nil, 0, err
	}
	args := []any{actor.OrganizationID, project.ID}
	arg := func(value any) string {
		args = append(args, value)
		return fmt.Sprintf("$%d", len(args))
	}
	shotBranch, captureBranch := "s.branch_id is null", visualContextCaptureBranchSQL("")
	if branch.id != nil {
		id := arg(*branch.id)
		shotBranch = "(s.branch_id is null or s.branch_id = " + id + "::uuid)"
		captureBranch = visualContextCaptureBranchSQL(id)
	}

	// A screenshot and a capture match a search, source and file each in its own way. A screen
	// matches when one of its captures does.
	shotMatch, captureMatch := []string{"true"}, []string{"true"}
	if search := trimEditorCat(query.Get("q")); search != "" {
		if utf8.RuneCountInString(search) > visualContextLibraryMaxQueryLen {
			return nil, 0, editorCatFailure(400, "invalid_project_payload", "Search is too long")
		}
		pattern := arg("%" + escapeEditorCatIlike(search) + "%")
		shotMatch = append(shotMatch, fmt.Sprintf(`(
            coalesce(s.name, '') ilike %[1]s or s.filename ilike %[1]s
            or exists (
                select 1 from project_visual_context_bindings sb
                join project_translation_keys sk on sk.id = sb.translation_key_id
                where sb.screenshot_id = s.id and (sk.key ilike %[1]s or sk.source_text ilike %[1]s)
            ))`, pattern))
		captureMatch = append(captureMatch, fmt.Sprintf(`(
            coalesce(c.title, '') ilike %[1]s or c.screen_id ilike %[1]s
            or exists (
                select 1 from project_visual_context_occurrences so
                join project_translation_keys sk on sk.id = so.translation_key_id
                where so.revision_id = v.id and (sk.key ilike %[1]s or sk.source_text ilike %[1]s)
            ))`, pattern))
	}
	if source := trimEditorCat(query.Get("source")); source != "" {
		if !visualContextGallerySource(source) {
			return nil, 0, editorCatFailure(400, "invalid_project_payload", "Unknown screenshot source")
		}
		value := arg(source)
		shotMatch = append(shotMatch, visualContextSourceSQL+" = "+value)
		captureMatch = append(captureMatch, "c.source = "+value)
	}
	if sourcePath := trimEditorCat(query.Get("sourcePath")); sourcePath != "" && !isEditorCatAllFiles(sourcePath) {
		if len(sourcePath) > 2048 {
			return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
		}
		fileID, fileErr := api.sourceFileID(r, actor, project, sourcePath)
		if fileErr != nil {
			return nil, 0, fileErr
		}
		fileArg, pathArg := arg(fileID), arg(sourcePath)
		// Main's pictures on a branch show main's copy of the file.
		inFile := func(owner string) string {
			return fmt.Sprintf(`(fk.repository_source_file_id = %s
                or (%s.branch_id is null and ff.source_path = %s and ff.branch_name = %s))`,
				fileArg, owner, pathArg, visualContextDefaultBranchSQL)
		}
		shotMatch = append(shotMatch, `exists (
            select 1 from project_visual_context_bindings fb
            join project_translation_keys fk on fk.id = fb.translation_key_id
            left join repository_source_files ff on ff.id = fk.repository_source_file_id
            where fb.screenshot_id = s.id and `+inFile("s")+`)`)
		captureMatch = append(captureMatch, `exists (
            select 1 from project_visual_context_occurrences fo
            join project_translation_keys fk on fk.id = fo.translation_key_id
            left join repository_source_files ff on ff.id = fk.repository_source_file_id
            where fo.revision_id = v.id and `+inFile("c")+`)`)
	}
	itemMatch := "matched"
	switch filter := trimEditorCat(query.Get("filter")); filter {
	case "":
	case "unbound":
		itemMatch += " and strings = 0"
	case "auto_matches":
		itemMatch += " and to_review > 0"
	case "needs_fix":
		itemMatch += " and (unresolved > 0 or refused > 0)"
	default:
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Unknown screenshot filter")
	}
	kindMatch := "true"
	switch kind := trimEditorCat(query.Get("kind")); kind {
	case "":
	case visualContextMediaImage, visualContextMediaHTML, visualContextMediaVideo:
		kindMatch = "kind = " + arg(kind)
	default:
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Unknown screenshot kind")
	}

	// A screenshot that only stands in for a capture is that capture's picture, not one more.
	sql := `
        with captures as materialized (
            select c.id, c.source_instance, c.screen_id, c.title, c.locale, c.viewport_width,
                   c.viewport_height, c.variant, c.branch_id, v.id as revision_id,
                   coalesce(v.media_type, f.media_type) as media_type,
                   greatest(v.created_at, f.updated_at) as at,
                   (f.id is not null) as refused,
                   case when v.media_type = 'html'
                        then greatest(coalesce(jsonb_array_length(v.preview_manifest->'nodes'), 0) - oc.nodes, 0)
                        else 0 end as unresolved,
                   (select count(distinct vs.group_id) from project_visual_context_video_suggestions vs
                    where vs.revision_id = v.id and vs.status = 'pending') as to_review,
                   (` + strings.Join(captureMatch, " and ") + `) as matched,
                   row_number() over (
                       partition by c.source_instance, c.screen_id
                       order by (v.id is null), (c.branch_id is null), (c.variant <> 'default'),
                                (lower(split_part(replace(c.locale, '_', '-'), '-', 1)) is distinct from
                                 lower(split_part(replace(pr.source_locale, '_', '-'), '-', 1))),
                                c.viewport_width desc, c.viewport_height desc, c.locale, c.id
                   ) as place
            from project_visual_context_captures c
            join projects pr on pr.id = c.project_id` + visualContextCaptureRevisionsSQL + `
            where c.organization_id = $1 and c.project_id = $2 and ` + captureBranch + `
              and (v.id is not null or f.id is not null)
        ),
        capture_strings as (
            select cp.source_instance, cp.screen_id, count(distinct o.translation_key_id)::int as strings
            from captures cp
            join project_visual_context_occurrences o on o.revision_id = cp.revision_id
            group by cp.source_instance, cp.screen_id
        ),
        screens as (
            select (array_agg(cp.id order by cp.place))[1] as id,
                   (array_agg(cp.media_type order by cp.place))[1] as kind,
                   coalesce((array_agg(cp.title order by cp.place) filter (where trim(cp.title) <> ''))[1], cp.screen_id) as name,
                   max(cp.at) as at, coalesce(max(cs.strings), 0) as strings,
                   sum(cp.to_review)::int as to_review, max(cp.unresolved)::int as unresolved,
                   count(*) filter (where cp.refused)::int as refused,
                   bool_and(cp.branch_id is null) as on_main, bool_or(cp.matched) as matched,
                   count(*)::int as captures,
                   jsonb_agg(distinct jsonb_build_object('width', cp.viewport_width, 'height', cp.viewport_height)) as viewports,
                   array_agg(distinct cp.variant) as variants, array_agg(distinct cp.locale) as locales
            from captures cp
            left join capture_strings cs on cs.source_instance = cp.source_instance and cs.screen_id = cp.screen_id
            group by cp.source_instance, cp.screen_id
        ),
        items as materialized (
            select 'screenshot' as type, s.id, 'image' as kind, coalesce(s.name, s.filename) as name,
                   s.created_at as at, coalesce(c.manual_count, 0) + coalesce(c.auto_count, 0) as strings,
                   coalesce(c.auto_count, 0) as to_review, 0 as unresolved, 0 as refused,
                   (s.branch_id is null) as on_main, (` + strings.Join(shotMatch, " and ") + `) as matched,
                   1 as captures, '[]'::jsonb as viewports, '{}'::text[] as variants, '{}'::text[] as locales
            ` + visualContextLibraryScreenshotFromSQL + `
            where s.organization_id = $1 and s.project_id = $2 and s.status = 'ready' and ` + shotBranch + `
              and not (coalesce(c.manual_count, 0) + coalesce(c.auto_count, 0) = 0 and exists (
                  select 1 from project_visual_context_asset_revisions fr
                  where fr.fallback_screenshot_id = s.id and fr.status = 'ready'))
            union all
            select 'capture', id, kind, name, at, strings, to_review, unresolved, refused, on_main, matched,
                   captures, viewports, variants, locales
            from screens
        ),
        shown as materialized (select * from items where ` + itemMatch + `),
        page as (
            select *, row_number() over (order by on_main, ` + order + `) as position
            from shown where ` + kindMatch + `
            order by position
            limit ` + arg(limit) + ` offset ` + arg(offset) + `
        )
        select (select count(*) from items)::int,
               t.total, t.images, t.html, t.videos, a.to_review, a.to_review_items, a.unresolved, a.refused,
               coalesce(page.type, ''), coalesce(page.id::text, ''), coalesce(page.kind, ''),
               coalesce(page.strings, 0), coalesce(page.to_review, 0), coalesce(page.unresolved, 0),
               coalesce(page.refused, 0), coalesce(page.captures, 0), coalesce(page.viewports, '[]'),
               coalesce(page.variants, '{}'), coalesce(page.locales, '{}')
        from (
            select count(*)::int as total, count(*) filter (where kind = 'image')::int as images,
                   count(*) filter (where kind = 'html')::int as html,
                   count(*) filter (where kind = 'video')::int as videos
            from shown
        ) t
        cross join (
            select coalesce(sum(to_review), 0)::int as to_review, count(*) filter (where to_review > 0)::int as to_review_items,
                   coalesce(sum(unresolved), 0)::int as unresolved, coalesce(sum(refused), 0)::int as refused
            from items
        ) a
        left join page on true
        order by page.position`
	rows, err := api.Pool.Query(r.Context(), sql, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var counts editorCatVisualContextGalleryCounts
	var attention editorCatVisualContextGalleryAttention
	var libraryTotal int
	items := make([]editorCatVisualContextGalleryItem, 0, limit)
	ids := make([]string, 0, limit)
	for rows.Next() {
		var item editorCatVisualContextGalleryItem
		var id string
		capture := editorCatVisualContextGalleryCapture{}
		if err := rows.Scan(&libraryTotal,
			&counts.All, &counts.Image, &counts.HTML, &counts.Video,
			&attention.ToReviewCount, &attention.ToReviewItems, &attention.UnresolvedCount, &attention.RefusedCount,
			&item.Type, &id, &item.Kind,
			&capture.StringsCount, &capture.ToReviewCount, &capture.UnresolvedCount,
			&capture.RefusedCount, &capture.CaptureCount, &capture.Viewports, &capture.Variants, &capture.Locales,
		); err != nil {
			return nil, 0, err
		}
		// A page past the end is one row with the counts and no item.
		if id == "" {
			continue
		}
		if item.Type == visualContextGalleryCapture {
			item.Capture = &capture
		}
		items = append(items, item)
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	rows.Close()

	items, err = api.fillVisualContextGallery(r, actor, project, branch, items, ids)
	if err != nil {
		return nil, 0, err
	}
	total := counts.All
	switch trimEditorCat(query.Get("kind")) {
	case visualContextMediaImage:
		total = counts.Image
	case visualContextMediaHTML:
		total = counts.HTML
	case visualContextMediaVideo:
		total = counts.Video
	}
	return map[string]any{
		"items":        items,
		"total":        total,
		"libraryTotal": libraryTotal,
		"counts":       counts,
		"attention":    attention,
		"canManage":    actor.CanEdit(),
	}, http.StatusOK, nil
}

// fillVisualContextGallery reads the page's screenshots and covers. ids are the items' own. One
// that was deleted since the page was read is left out.
func (api *editorCatAPI) fillVisualContextGallery(r *http.Request, actor editorCatActor, project editorCatProject, branch visualContextBranch, items []editorCatVisualContextGalleryItem, ids []string) ([]editorCatVisualContextGalleryItem, error) {
	var screenshotIDs, captureIDs []string
	for i, item := range items {
		if item.Type == visualContextGalleryScreenshot {
			screenshotIDs = append(screenshotIDs, ids[i])
		} else {
			captureIDs = append(captureIDs, ids[i])
		}
	}
	screenshots := map[string]editorCatVisualContextLibraryScreenshot{}
	if len(screenshotIDs) > 0 {
		found, err := api.queryVisualContextLibraryScreenshots(r, `
        where s.organization_id = $1 and s.project_id = $2 and s.status = 'ready' and s.id = any($3::uuid[])`,
			[]any{actor.OrganizationID, project.ID, screenshotIDs})
		if err != nil {
			return nil, err
		}
		for _, shot := range found {
			screenshots[shot.ID] = shot
		}
	}
	captures := map[string]editorCatVisualContextLibraryCapture{}
	if len(captureIDs) > 0 {
		found, err := api.queryVisualContextLibraryCaptures(r, branch, `
        where c.organization_id = $1 and c.project_id = $2 and c.id = any($3::uuid[])`,
			[]any{actor.OrganizationID, project.ID, captureIDs})
		if err != nil {
			return nil, err
		}
		for _, capture := range found {
			captures[capture.ID] = capture
		}
	}
	filled := make([]editorCatVisualContextGalleryItem, 0, len(items))
	for i, item := range items {
		if item.Type == visualContextGalleryScreenshot {
			shot, ok := screenshots[ids[i]]
			if !ok {
				continue
			}
			item.Screenshot = &shot
		} else {
			cover, ok := captures[ids[i]]
			if !ok {
				continue
			}
			item.Capture.Cover = cover
		}
		filled = append(filled, item)
	}
	return filled, nil
}
