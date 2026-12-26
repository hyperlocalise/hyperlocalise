package main

import (
	"net/http"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/jackc/pgx/v5"
)

// editorCatStringScreenshotsMax matches the other per-page lookups of the editor grid, so one
// page of rows costs one request.
const editorCatStringScreenshotsMax = 50

type editorCatStringScreenshotsBody struct {
	SourcePath        string   `json:"sourcePath"`
	ExternalStringIDs []string `json:"externalStringIds"`
}

// editorCatRowScreenshot is a picture that one or more of the requested strings appear in.
type editorCatRowScreenshot struct {
	ID       string  `json:"id"`
	Name     *string `json:"name"`
	ImageURL string  `json:"imageUrl"`
}

// editorCatStringScreenshot is the first picture of one string.
type editorCatStringScreenshot struct {
	ExternalStringID string `json:"externalStringId"`
	ScreenshotID     string `json:"screenshotId"`
	// Marker is where the string is in the picture, when that is known.
	Marker *editorCatVisualContextMarker `json:"marker"`
	// Count is how many pictures the string has, this one included.
	Count int `json:"count"`
}

// visualContextRequestedKeysSQL is the requested strings ($3) as (string_id, key_id, own): each
// string itself, and for one on a version branch also its main twin (the same key in the same
// file), as in listVisualContextScreenshots. $4 is the file, or empty for all files, and $5 the
// branch a person here through a task is held to, or empty.
const visualContextRequestedKeysSQL = `
        requested as materialized (
            select k.id, k.key, k.branch_name, f.source_path
            from project_translation_keys k
            left join repository_source_files f on f.id = k.repository_source_file_id
                and f.organization_id = k.organization_id and f.project_id = k.project_id
            where k.id = any($3::uuid[]) and k.organization_id = $1 and k.project_id = $2
              and ($4 = '' or f.source_path = $4)
              and ($5 = '' or f.branch_name = $5)
        ),
        keys as materialized (
            select id as string_id, id as key_id, true as own from requested
            union all
            select r.id, mk.id, false
            from requested r
            join project_translation_keys mk on mk.project_id = $2 and mk.key = r.key
                and mk.branch_name = ` + visualContextDefaultBranchSQL + `
            left join repository_source_files mf on mf.id = mk.repository_source_file_id
            where r.branch_name <> ` + visualContextDefaultBranchSQL + `
              and mf.source_path is not distinct from r.source_path
        )`

// visualContextStringScreenshotsSQL lists the ready screenshots of the requested strings, in the
// order the Details panel shows them.
const visualContextStringScreenshotsSQL = `
        with ` + visualContextRequestedKeysSQL + `
        select q.string_id::text, s.id::text, s.name, s.object_location, s.object_key,
               b.marker_left, b.marker_top, b.marker_width, b.marker_height
        from keys q
        join project_visual_context_bindings b on b.organization_id = $1 and b.project_id = $2
            and b.translation_key_id = q.key_id
        join project_visual_context_screenshots s on s.id = b.screenshot_id and s.status = 'ready'
        where q.own or s.branch_id is null
        order by q.string_id, (s.branch_id is null), q.own desc, s.created_at desc, s.id`

// visualContextStringCapturesSQL lists the pictures of the captures that show the requested
// strings: an image capture itself, else the still that stands in for a page or a video. Only a
// capture's latest ready revision counts, and one with no picture is left out.
const visualContextStringCapturesSQL = `
        with ` + visualContextRequestedKeysSQL + `
        select q.string_id::text, coalesce(s.id, v.id)::text, c.title,
               coalesce(s.object_location, v.object_location),
               case when v.media_type = 'image' then v.object_key
                    else coalesce(s.object_key, v.thumbnail_object_key) end,
               case when v.media_type = 'image' then o.region_left end,
               case when v.media_type = 'image' then o.region_top end,
               case when v.media_type = 'image' then o.region_width end,
               case when v.media_type = 'image' then o.region_height end
        from keys q
        join project_visual_context_occurrences o on o.translation_key_id = q.key_id
        join project_visual_context_asset_revisions v on v.id = o.revision_id
            and v.organization_id = $1 and v.project_id = $2 and v.status = 'ready'
        join project_visual_context_captures c on c.id = v.capture_id
        left join project_visual_context_screenshots s on s.id = v.fallback_screenshot_id
            and s.status = 'ready' and v.media_type <> 'image'
        where (q.own or c.branch_id is null)
          and (v.media_type = 'image' or s.id is not null or v.thumbnail_object_key is not null)
          and not exists (
              select 1 from project_visual_context_asset_revisions newer
              where newer.capture_id = v.capture_id and newer.status = 'ready' and newer.revision > v.revision
          )
        order by q.string_id, (c.branch_id is null), c.screen_id, c.locale, c.viewport_width,
                 c.viewport_height, c.variant, c.id, q.own desc, o.position`

// loadStringScreenshots serves `POST .../visual-context/strings`: the first picture of each string
// on a page of the editor grid, and how many it has. Strings that share a picture share its link,
// so the browser downloads it once. A string with no screenshot gets the picture of a capture that
// shows it. Strings without either, and ids that are no string of the file, are left out.
func (api *editorCatAPI) loadStringScreenshots(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body editorCatStringScreenshotsBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	sourcePath := trimEditorCat(body.SourcePath)
	if sourcePath == "" || len(sourcePath) > 2048 ||
		len(body.ExternalStringIDs) == 0 || len(body.ExternalStringIDs) > editorCatStringScreenshotsMax {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	ids := make([]string, 0, len(body.ExternalStringIDs))
	for _, id := range body.ExternalStringIDs {
		// Whole files, such as images, have rows too, and other ids name no string.
		if parsed, err := uuid.Parse(id); err == nil {
			ids = append(ids, parsed.String())
		}
	}
	if contenteditor.IsAllFiles(sourcePath) {
		sourcePath = ""
	}
	branch := ""
	if actor.TaskScope != nil {
		branch = actor.Branch
	}
	found := map[string]*visualContextStringPicture{}
	for _, sql := range []string{visualContextStringScreenshotsSQL, visualContextStringCapturesSQL} {
		// The captures are for the strings that have no screenshot.
		missing := make([]string, 0, len(ids))
		for _, id := range ids {
			if found[id] == nil {
				missing = append(missing, id)
			}
		}
		if len(missing) == 0 {
			break
		}
		rows, err := api.Pool.Query(r.Context(), sql, actor.OrganizationID, project.ID, missing, sourcePath, branch)
		if err != nil {
			return nil, 0, err
		}
		if err := collectStringPictures(rows, found); err != nil {
			return nil, 0, err
		}
	}
	screenshots := make([]editorCatRowScreenshot, 0, len(found))
	strings := make([]editorCatStringScreenshot, 0, len(found))
	signed := map[string]bool{}
	for _, id := range ids {
		picture := found[id]
		if picture == nil {
			continue
		}
		delete(found, id) // An id sent twice is answered once.
		strings = append(strings, editorCatStringScreenshot{
			ExternalStringID: id,
			ScreenshotID:     picture.id,
			Marker:           picture.marker,
			Count:            len(picture.seen),
		})
		if signed[picture.id] {
			continue
		}
		signed[picture.id] = true
		imageURL, err := api.signVisualContextDownload(r, picture.location, picture.key)
		if err != nil {
			return nil, 0, err
		}
		screenshots = append(screenshots, editorCatRowScreenshot{ID: picture.id, Name: picture.name, ImageURL: imageURL})
	}
	noteRequest(r, "strings", len(ids), "with_screenshot", len(strings), "screenshots", len(screenshots))
	return map[string]any{"screenshots": screenshots, "strings": strings}, http.StatusOK, nil
}

// visualContextStringPicture is the first picture of a string, and the ids of all it has.
type visualContextStringPicture struct {
	id, location, key string
	name              *string
	marker            *editorCatVisualContextMarker
	seen              map[string]bool
}

// collectStringPictures reads rows that are in order per string: the first is the one to show.
func collectStringPictures(rows pgx.Rows, found map[string]*visualContextStringPicture) error {
	defer rows.Close()
	for rows.Next() {
		var stringID string
		var picture visualContextStringPicture
		var left, top, width, height *float64
		if err := rows.Scan(&stringID, &picture.id, &picture.name, &picture.location, &picture.key,
			&left, &top, &width, &height); err != nil {
			return err
		}
		first := found[stringID]
		if first == nil {
			picture.marker = visualContextMarkerFromColumns(left, top, width, height)
			picture.seen = map[string]bool{}
			first = &picture
			found[stringID] = first
		}
		first.seen[picture.id] = true
	}
	return rows.Err()
}
