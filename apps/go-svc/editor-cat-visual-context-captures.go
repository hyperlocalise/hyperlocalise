package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/previewbundle"
	"github.com/hyperlocalise/hyperlocalise/internal/visualcapture"
	"github.com/jackc/pgx/v5"
)

// The Screenshots library lists versioned captures (HTML previews from Storybook, manual
// uploads and later Figma or the browser extension) beside screenshots. A person can see
// each capture's latest working revision, the last refused upload, and every node of an
// HTML revision the import could not bind, and bind it to a string by hand.

const (
	visualContextCaptureListMax = 1000

	visualContextNodeBound    = "bound"
	visualContextNodeUnbound  = "unbound"
	visualContextNodeNotFound = visualcapture.KeyNotFound
	visualContextNodeAmbig    = visualcapture.KeyAmbiguous
)

type editorCatVisualContextCaptureRevisionSummary struct {
	ID       string `json:"id"`
	Revision int    `json:"revision"`
	// MediaType is image, html or video.
	MediaType string `json:"mediaType"`
	// CapturedAt is when the producer took the capture, from the bundle manifest.
	CapturedAt *string   `json:"capturedAt"`
	UploadedAt time.Time `json:"uploadedAt"`
	Digest     *string   `json:"digest"`
	// MappedKeyCount is how many different strings the revision shows.
	MappedKeyCount  int `json:"mappedKeyCount"`
	OccurrenceCount int `json:"occurrenceCount"`
	// NodeCount and UnresolvedCount are for HTML: the manifest's nodes, and those no
	// string is bound to.
	NodeCount       int     `json:"nodeCount"`
	UnresolvedCount int     `json:"unresolvedCount"`
	ThumbnailURL    *string `json:"thumbnailUrl"`
	// DurationMs is for videos.
	DurationMs *int `json:"durationMs"`
}

type editorCatVisualContextCaptureFailure struct {
	RevisionID  string                  `json:"revisionId"`
	Revision    int                     `json:"revision"`
	AttemptedAt time.Time               `json:"attemptedAt"`
	Problems    []previewbundle.Problem `json:"problems"`
}

type editorCatVisualContextLibraryCapture struct {
	editorCatVisualContextCapture
	// BranchName is the version branch the capture belongs to; null on main.
	BranchName *string `json:"branchName"`
	// Inherited is true for a default-branch capture listed on a version branch.
	Inherited bool      `json:"inherited"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
	// CreatedBy is who first added the capture; null for API keys.
	CreatedBy *editorCatVisualContextLibraryCreator `json:"createdBy"`
	// Latest is the newest ready revision, which the editor shows.
	Latest *editorCatVisualContextCaptureRevisionSummary `json:"latest"`
	// Failure is the newest refused upload, when it is newer than Latest.
	Failure *editorCatVisualContextCaptureFailure `json:"failure"`
}

// listVisualContextCaptures serves the captures section of the Screenshots page.
//
// Query: branch, q (title or screen ID), screenId (exact) and source. A version branch lists its own
// captures first, then the default branch's that it does not capture itself.
func (api *editorCatAPI) listVisualContextCaptures(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	branch, err := api.resolveVisualContextBranch(r, actor, project)
	if err != nil {
		return nil, 0, err
	}
	args := []any{actor.OrganizationID, project.ID}
	arg := func(value any) string {
		args = append(args, value)
		return "$" + strconv.Itoa(len(args))
	}
	conditions := []string{"c.organization_id = $1", "c.project_id = $2"}
	if branch.id == nil {
		conditions = append(conditions, visualContextCaptureBranchSQL(""))
	} else {
		conditions = append(conditions, visualContextCaptureBranchSQL(arg(*branch.id)))
	}
	query := r.URL.Query()
	if search := trimEditorCat(query.Get("q")); search != "" {
		if utf8.RuneCountInString(search) > visualContextLibraryMaxQueryLen {
			return nil, 0, editorCatFailure(400, "invalid_project_payload", "Search is too long")
		}
		pattern := arg("%" + escapeEditorCatIlike(search) + "%")
		conditions = append(conditions, fmt.Sprintf("(coalesce(c.title, '') ilike %[1]s or c.screen_id ilike %[1]s)", pattern))
	}
	// screenId is an exact match, so an upload finds the capture it updates whatever the
	// page's search shows.
	if screenID := trimEditorCat(query.Get("screenId")); screenID != "" {
		if len(screenID) > visualcapture.MaxIDLen {
			return nil, 0, editorCatFailure(400, "invalid_project_payload", "screenId is too long")
		}
		conditions = append(conditions, "c.screen_id = "+arg(screenID))
	}
	if source := trimEditorCat(query.Get("source")); source != "" {
		if _, ok := visualcapture.Sources[source]; !ok {
			return nil, 0, editorCatFailure(400, "invalid_project_payload", "Unknown capture source")
		}
		conditions = append(conditions, "c.source = "+arg(source))
	}
	limit := arg(visualContextCaptureListMax + 1)

	captures, err := api.queryVisualContextLibraryCaptures(r, branch, `
        where `+strings.Join(conditions, " and ")+`
        order by (c.branch_id is null), coalesce(c.title, c.screen_id), c.screen_id, c.source_instance,
                 c.variant, c.viewport_width, c.viewport_height, c.locale, c.id
        limit `+limit, args)
	if err != nil {
		return nil, 0, err
	}
	truncated := len(captures) > visualContextCaptureListMax
	if truncated {
		captures = captures[:visualContextCaptureListMax]
	}
	return map[string]any{
		"captures":  captures,
		"truncated": truncated,
		"canManage": actor.CanEdit(),
	}, http.StatusOK, nil
}

// visualContextCaptureBranchSQL keeps main's captures (c), or with the parameter of a version
// branch's ID that branch's own and the main ones it does not capture itself.
func visualContextCaptureBranchSQL(branchID string) string {
	if branchID == "" {
		return "c.branch_id is null"
	}
	return `(c.branch_id = ` + branchID + `::uuid or (c.branch_id is null and not exists (
            select 1 from project_visual_context_captures bc
            where bc.project_id = c.project_id and bc.branch_id = ` + branchID + `::uuid
              and bc.source_instance = c.source_instance and bc.screen_id = c.screen_id
              and bc.locale = c.locale and bc.viewport_width = c.viewport_width
              and bc.viewport_height = c.viewport_height and bc.variant = c.variant
        )))`
}

// visualContextCaptureRevisionsSQL joins to a capture (c) its latest ready revision (v), what
// that shows (oc), and the newest refused upload since (f).
const visualContextCaptureRevisionsSQL = `
        left join lateral (
            select * from project_visual_context_asset_revisions r
            where r.capture_id = c.id and r.status = 'ready'
            order by r.revision desc limit 1
        ) v on true
        left join lateral (
            select count(distinct o.translation_key_id) as keys, count(*) as occurrences,
                   count(distinct o.node_id) as nodes
            from project_visual_context_occurrences o where o.revision_id = v.id
        ) oc on true
        left join lateral (
            select * from project_visual_context_asset_revisions r
            where r.capture_id = c.id and r.status = 'upload_pending'
              and r.validation_problems is not null and r.revision > coalesce(v.revision, 0)
            order by r.revision desc limit 1
        ) f on true`

// queryVisualContextLibraryCaptures reads the captures that tail (where, order by and limit)
// keeps, with links to their thumbnails.
func (api *editorCatAPI) queryVisualContextLibraryCaptures(r *http.Request, branch visualContextBranch, tail string, args []any) ([]editorCatVisualContextLibraryCapture, error) {
	rows, err := api.Pool.Query(r.Context(), `
        select c.id::text, c.source, c.source_instance, c.screen_id, c.locale,
               c.viewport_width, c.viewport_height, c.variant, c.title, b.name,
               c.created_at, c.updated_at,
               u.id::text, nullif(trim(concat_ws(' ', u.first_name, u.last_name)), ''),
               v.id::text, v.revision, v.media_type, v.preview_manifest->>'capturedAt', v.created_at,
               v.content_digest, coalesce(oc.keys, 0), coalesce(oc.occurrences, 0), coalesce(oc.nodes, 0),
               coalesce(jsonb_array_length(v.preview_manifest->'nodes'), 0),
               v.object_location, v.object_key, v.thumbnail_object_key, v.duration_ms,
               s.object_location, s.object_key,
               f.id::text, f.revision, f.updated_at, f.validation_problems
        from project_visual_context_captures c
        left join project_branches b on b.id = c.branch_id`+visualContextCaptureRevisionsSQL+`
        left join project_visual_context_screenshots s
            on s.id = v.fallback_screenshot_id and s.status = 'ready'
        left join users u on u.id = c.created_by_user_id
        `+tail, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	captures := []editorCatVisualContextLibraryCapture{}
	for rows.Next() {
		var capture editorCatVisualContextLibraryCapture
		var revisionID, mediaType, revisionLocation, revisionKey, thumbnailKey *string
		var revisionNumber, failureRevision, durationMs *int
		var createdByID, createdByName *string
		var capturedAt, digest, failureID *string
		var uploadedAt, failureAt *time.Time
		var keyCount, occurrenceCount, boundNodes, nodeCount int
		var fallbackLocation, fallbackKey *string
		var failureProblems []byte
		if err := rows.Scan(&capture.ID, &capture.Source, &capture.SourceInstance, &capture.ScreenID, &capture.Locale,
			&capture.Viewport.Width, &capture.Viewport.Height, &capture.Variant, &capture.Title, &capture.BranchName,
			&capture.CreatedAt, &capture.UpdatedAt, &createdByID, &createdByName,
			&revisionID, &revisionNumber, &mediaType, &capturedAt, &uploadedAt,
			&digest, &keyCount, &occurrenceCount, &boundNodes, &nodeCount,
			&revisionLocation, &revisionKey, &thumbnailKey, &durationMs,
			&fallbackLocation, &fallbackKey,
			&failureID, &failureRevision, &failureAt, &failureProblems,
		); err != nil {
			return nil, err
		}
		if createdByID != nil {
			capture.CreatedBy = &editorCatVisualContextLibraryCreator{ID: *createdByID, Name: createdByName}
		}
		capture.Inherited = branch.id != nil && capture.BranchName == nil
		if revisionID != nil {
			latest := &editorCatVisualContextCaptureRevisionSummary{
				ID: *revisionID, Revision: *revisionNumber, MediaType: *mediaType, CapturedAt: capturedAt,
				UploadedAt: *uploadedAt, Digest: digest, MappedKeyCount: keyCount, OccurrenceCount: occurrenceCount,
				NodeCount: nodeCount, DurationMs: durationMs,
			}
			if *mediaType == visualContextMediaHTML {
				latest.UnresolvedCount = max(nodeCount-boundNodes, 0)
			}
			// The fallback screenshot is what the editor shows when the asset cannot
			// render, so it is the thumbnail. Otherwise an image is its own thumbnail and
			// a bundle uses the screenshot it carries and a video its poster.
			var location, key *string
			switch {
			case fallbackLocation != nil && fallbackKey != nil:
				location, key = fallbackLocation, fallbackKey
			case *mediaType == visualContextMediaImage:
				location, key = revisionLocation, revisionKey
			case thumbnailKey != nil:
				location, key = revisionLocation, thumbnailKey
			}
			if location != nil && key != nil {
				url, signErr := api.signVisualContextDownload(r, *location, *key)
				if signErr != nil {
					return nil, signErr
				}
				latest.ThumbnailURL = &url
			}
			capture.Latest = latest
		}
		if failureID != nil {
			failure := &editorCatVisualContextCaptureFailure{
				RevisionID: *failureID, Revision: *failureRevision, AttemptedAt: *failureAt,
				Problems: []previewbundle.Problem{},
			}
			if err := json.Unmarshal(failureProblems, &failure.Problems); err != nil {
				return nil, err
			}
			capture.Failure = failure
		}
		captures = append(captures, capture)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return captures, nil
}

type editorCatVisualContextNodeString struct {
	TranslationKeyID string  `json:"translationKeyId"`
	Key              string  `json:"key"`
	SourcePath       *string `json:"sourcePath"`
	SourceText       string  `json:"sourceText"`
}

type editorCatVisualContextNodeBinding struct {
	NodeID string `json:"nodeId"`
	// Key and SourcePath are what the bundle manifest names.
	Key        string  `json:"key"`
	SourcePath *string `json:"sourcePath"`
	// Status is bound, unbound (one string has the key; a person has not bound it),
	// ambiguous (several do) or not_found (none does).
	Status  string                             `json:"status"`
	Binding *editorCatVisualContextNodeString  `json:"binding"`
	Strings []editorCatVisualContextNodeString `json:"candidates"`
}

// visualContextHTMLRevision is a ready HTML revision with the branch its capture is on.
type visualContextHTMLRevision struct {
	id, captureID string
	revision      int
	branchName    string
	nodes         []previewbundle.Node
}

// loadVisualContextRevisionNodes reads a ready HTML revision and its manifest's nodes.
// With tx set it locks the revision, so concurrent binding changes apply one at a time.
func (api *editorCatAPI) loadVisualContextRevisionNodes(r *http.Request, tx pgx.Tx, actor editorCatActor, project editorCatProject) (visualContextHTMLRevision, error) {
	var revision visualContextHTMLRevision
	notFound := editorCatFailure(404, "visual_context_revision_not_found", "Visual context revision not found")
	id, err := parseEditorCatUUID(r.PathValue("revisionId"))
	if err != nil {
		return revision, notFound
	}
	sql := `
        select v.id::text, v.capture_id::text, v.revision, coalesce(b.name, ` + visualContextDefaultBranchSQL + `),
               v.preview_manifest
        from project_visual_context_asset_revisions v
        join project_visual_context_captures c on c.id = v.capture_id
        left join project_branches b on b.id = c.branch_id
        where v.id = $3 and v.organization_id = $1 and v.project_id = $2
          and v.media_type = 'html' and v.status = 'ready' and v.preview_manifest is not null`
	var row pgx.Row
	if tx != nil {
		row = tx.QueryRow(r.Context(), sql+` for update of v`, actor.OrganizationID, project.ID, id)
	} else {
		row = api.Pool.QueryRow(r.Context(), sql, actor.OrganizationID, project.ID, id)
	}
	var manifest []byte
	err = row.Scan(&revision.id, &revision.captureID, &revision.revision, &revision.branchName, &manifest)
	if errors.Is(err, pgx.ErrNoRows) {
		return revision, notFound
	}
	if err != nil {
		return revision, err
	}
	var parsed previewbundle.Manifest
	if err := json.Unmarshal(manifest, &parsed); err != nil {
		return revision, err
	}
	revision.nodes = parsed.Nodes
	return revision, nil
}

// visualContextRevisionBindings lists every node of the revision with the string bound to
// it, or the strings it could be bound to.
func (api *editorCatAPI) visualContextRevisionBindings(r *http.Request, actor editorCatActor, project editorCatProject, revision visualContextHTMLRevision) ([]editorCatVisualContextNodeBinding, error) {
	bound := map[string]editorCatVisualContextNodeString{}
	rows, err := api.Pool.Query(r.Context(), `
        select o.node_id, k.id::text, k.key, f.source_path, k.source_text
        from project_visual_context_occurrences o
        join project_translation_keys k on k.id = o.translation_key_id
        left join repository_source_files f on f.id = k.repository_source_file_id
        where o.revision_id = $1
        order by o.position`, revision.id)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var nodeID string
		var value editorCatVisualContextNodeString
		if err := rows.Scan(&nodeID, &value.TranslationKeyID, &value.Key, &value.SourcePath, &value.SourceText); err != nil {
			rows.Close()
			return nil, err
		}
		if _, ok := bound[nodeID]; !ok {
			bound[nodeID] = value
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}

	keys := []string{}
	seen := map[string]struct{}{}
	for _, node := range revision.nodes {
		if _, ok := bound[node.ID]; ok {
			continue
		}
		if _, ok := seen[node.Key]; !ok {
			seen[node.Key] = struct{}{}
			keys = append(keys, node.Key)
		}
	}
	candidates := map[string][]editorCatVisualContextNodeString{}
	if len(keys) > 0 {
		rows, err := api.Pool.Query(r.Context(), `
            select k.id::text, k.key, f.source_path, k.source_text
            from project_translation_keys k
            left join repository_source_files f on f.id = k.repository_source_file_id
            where k.organization_id = $1 and k.project_id = $2 and k.branch_name = $3
              and k.key = any($4::text[])
            order by f.source_path, k.id`,
			actor.OrganizationID, project.ID, revision.branchName, keys,
		)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var value editorCatVisualContextNodeString
			if err := rows.Scan(&value.TranslationKeyID, &value.Key, &value.SourcePath, &value.SourceText); err != nil {
				rows.Close()
				return nil, err
			}
			candidates[value.Key] = append(candidates[value.Key], value)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}

	nodes := make([]editorCatVisualContextNodeBinding, 0, len(revision.nodes))
	for _, node := range revision.nodes {
		entry := editorCatVisualContextNodeBinding{NodeID: node.ID, Key: node.Key, Strings: []editorCatVisualContextNodeString{}}
		if node.SourcePath != "" {
			sourcePath := node.SourcePath
			entry.SourcePath = &sourcePath
		}
		if value, ok := bound[node.ID]; ok {
			entry.Status = visualContextNodeBound
			entry.Binding = &value
			nodes = append(nodes, entry)
			continue
		}
		// A node that names its file can only show a string of that file, as when the
		// import resolves it. Another file's string with the key is not offered.
		for _, candidate := range candidates[node.Key] {
			if node.SourcePath != "" && (candidate.SourcePath == nil || *candidate.SourcePath != node.SourcePath) {
				continue
			}
			entry.Strings = append(entry.Strings, candidate)
		}
		switch len(entry.Strings) {
		case 0:
			entry.Status = visualContextNodeNotFound
		case 1:
			entry.Status = visualContextNodeUnbound
		default:
			entry.Status = visualContextNodeAmbig
		}
		nodes = append(nodes, entry)
	}
	// Nodes that need a person come first, in manifest order.
	sort.SliceStable(nodes, func(i, j int) bool {
		return (nodes[i].Status != visualContextNodeBound) && (nodes[j].Status == visualContextNodeBound)
	})
	return nodes, nil
}

// loadVisualContextRevisionBindings returns every node of a ready HTML revision with its
// binding, to anyone who can read the project.
func (api *editorCatAPI) loadVisualContextRevisionBindings(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	revision, err := api.loadVisualContextRevisionNodes(r, nil, actor, project)
	if err != nil {
		return nil, 0, err
	}
	return api.visualContextBindingsResponse(r, actor, project, revision)
}

func (api *editorCatAPI) visualContextBindingsResponse(r *http.Request, actor editorCatActor, project editorCatProject, revision visualContextHTMLRevision) (any, int, error) {
	nodes, err := api.visualContextRevisionBindings(r, actor, project, revision)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{
		"revision": map[string]any{
			"id": revision.id, "captureId": revision.captureID, "revision": revision.revision,
			"branchName": revision.branchName,
		},
		"nodes":     nodes,
		"canManage": actor.CanEdit(),
	}, http.StatusOK, nil
}

type editorCatVisualContextNodeBindBody struct {
	NodeID string `json:"nodeId"`
	// TranslationKeyID is the string to bind; null removes the node's binding.
	TranslationKeyID *string `json:"translationKeyId"`
}

// setVisualContextNodeBinding binds one node of a ready HTML revision to a string the
// person chose on the capture's branch, or removes its binding. The bundle itself does not
// change. The next revision CI uploads keeps the choice while the node shows the same key.
func (api *editorCatAPI) setVisualContextNodeBinding(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	if !actor.CanEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	var body editorCatVisualContextNodeBindBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	body.NodeID = trimEditorCat(body.NodeID)
	if body.NodeID == "" {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "A nodeId is required")
	}
	tx, err := api.Pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	revision, err := api.loadVisualContextRevisionNodes(r, tx, actor, project)
	if err != nil {
		return nil, 0, err
	}
	// A protected branch refuses binding changes, as it does for screenshots. The branch
	// is the capture's, whatever branch the page shows. The check runs on the transaction:
	// asking the pool for a second connection while this one is held can use up the pool.
	if err := rejectProtectedBranchName(r.Context(), tx, project.ID, revision.branchName); err != nil {
		return nil, 0, err
	}
	var nodeKey *string
	for _, node := range revision.nodes {
		if node.ID == body.NodeID {
			key := node.Key
			nodeKey = &key
			break
		}
	}
	if nodeKey == nil {
		return nil, 0, editorCatFailure(404, "visual_context_node_not_found", "The preview has no node with this ID")
	}
	var keyID *string
	if body.TranslationKeyID != nil {
		id, parseErr := parseEditorCatUUID(*body.TranslationKeyID)
		if parseErr != nil {
			return nil, 0, editorCatFailure(404, "visual_context_key_not_found", "String not found on the capture's branch")
		}
		var exists bool
		if err := tx.QueryRow(r.Context(), `
            select exists (
                select 1 from project_translation_keys
                where id = $1 and organization_id = $2 and project_id = $3 and branch_name = $4
            )`, id, actor.OrganizationID, project.ID, revision.branchName,
		).Scan(&exists); err != nil {
			return nil, 0, err
		}
		if !exists {
			return nil, 0, editorCatFailure(404, "visual_context_key_not_found", "String not found on the capture's branch")
		}
		keyID = &id
	}
	if _, err := tx.Exec(r.Context(), `
        delete from project_visual_context_occurrences where revision_id = $1 and node_id = $2`,
		revision.id, body.NodeID); err != nil {
		return nil, 0, err
	}
	if keyID != nil {
		if _, err := tx.Exec(r.Context(), `
            insert into project_visual_context_occurrences (
                organization_id, project_id, revision_id, translation_key_id, position, kind, node_id, chosen_for_key
            )
            select $1, $2, $3, $4,
                   coalesce((select max(position) from project_visual_context_occurrences where revision_id = $3), -1) + 1,
                   'html_node', $5, $6`,
			actor.OrganizationID, project.ID, revision.id, *keyID, body.NodeID, *nodeKey); err != nil {
			return nil, 0, err
		}
	}
	if _, err := tx.Exec(r.Context(), `
        update project_visual_context_captures set updated_at = now() where id = $1`, revision.captureID); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	return api.visualContextBindingsResponse(r, actor, project, revision)
}

// rejectProtectedBranchName refuses a change to a protected branch's visual context.
func rejectProtectedBranchName(ctx context.Context, tx pgx.Tx, projectID, branchName string) error {
	var protected bool
	if err := tx.QueryRow(ctx, `
        select coalesce((
            select is_protected from project_branches
            where project_id = $1 and name = $2 and status = 'active'
        ), false)`, projectID, branchName).Scan(&protected); err != nil {
		return err
	}
	if protected {
		return editorCatFailure(http.StatusConflict, "protected_branch", "This branch is protected.")
	}
	return nil
}
