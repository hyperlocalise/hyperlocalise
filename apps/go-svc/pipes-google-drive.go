package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"golang.org/x/sync/errgroup"
)

const (
	googleDriveAPIBase     = "https://www.googleapis.com/drive/v3"
	googleDriveFolderMIME  = "application/vnd.google-apps.folder"
	googleDriveHTTPTimeout = 20 * time.Second
	// googleDriveMetadataTimeout bounds the Drive lookups behind the folder list, which answers
	// without their details rather than fail when Drive is slow.
	googleDriveMetadataTimeout     = 10 * time.Second
	googleDriveMetadataConcurrency = 8
	googleDriveBrowsePageSize      = 200
	googleDriveMaxBrowserFiles     = 5000
	googleDriveMaxFolderNameLength = 512
	googleDriveMaxPathLabelLength  = 2048

	googleDriveAPINotEnabledMessage = "The Google Drive API is not enabled for the OAuth project. Enable drive.googleapis.com in Google Cloud Console, then disconnect and reconnect Google Drive."
)

type googleDriveHTTP interface {
	Do(req *http.Request) (*http.Response, error)
}

type googleDriveFolderRecord struct {
	ID                      string  `json:"id"`
	OrganizationID          string  `json:"organizationId"`
	ConnectedByWorkosUserID string  `json:"connectedByWorkosUserId"`
	DriveID                 *string `json:"driveId"`
	FolderID                string  `json:"folderId"`
	Name                    string  `json:"name"`
	PathLabel               string  `json:"pathLabel"`
	CreatedAt               string  `json:"createdAt"`
	MimeType                *string `json:"mimeType"`
	IsFolder                bool    `json:"isFolder"`
}

type googleDriveChild struct {
	ID             string                    `json:"id"`
	Name           string                    `json:"name"`
	MimeType       string                    `json:"mimeType"`
	Size           *int64                    `json:"size"`
	ModifiedTime   *string                   `json:"modifiedTime"`
	IsFolder       bool                      `json:"isFolder"`
	Classification googleDriveClassification `json:"classification"`
}

type googleSharedDrive struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// googleDriveFile is a file resource as Google sends it; size is a decimal string.
type googleDriveFile struct {
	ID           string  `json:"id"`
	Name         string  `json:"name"`
	MimeType     string  `json:"mimeType"`
	Size         string  `json:"size"`
	ModifiedTime *string `json:"modifiedTime"`
	DriveID      string  `json:"driveId"`
}

// normalize trims the fields and reports whether the ones every item needs are there.
func (file *googleDriveFile) normalize() bool {
	file.ID = strings.TrimSpace(file.ID)
	file.Name = strings.TrimSpace(file.Name)
	file.MimeType = strings.TrimSpace(file.MimeType)
	return file.ID != "" && file.Name != "" && file.MimeType != ""
}

func (file googleDriveFile) sizeBytes() *int64 {
	size, err := strconv.ParseInt(strings.TrimSpace(file.Size), 10, 64)
	if err != nil {
		return nil
	}
	return &size
}

type googleDriveChildrenQuery struct {
	folderID, driveID, pageToken string
	// includeFiles is off unless asked for: the Iris desktop app shows every item as a folder.
	includeFiles     bool
	showTranslations bool
	depth            int
}

type googleDriveFileMeta struct {
	ID       string
	Name     string
	MimeType string
	Size     *int64
	DriveID  string
}

func (api *pipesAPI) registerGoogleDrive(mux *http.ServeMux, verifier SessionVerifier) {
	base := orgRoutePrefix + "/pipes/google-drive"
	route := func(pattern string, fn func(*http.Request, pipesActor) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handle(fn))
	}
	route("GET "+base+"/drives", api.listGoogleDrives)
	route("GET "+base+"/children", api.listGoogleDriveChildren)
	route("GET "+base+"/folders", api.listGoogleDriveFolders)
	route("POST "+base+"/folders", api.addGoogleDriveFolder)
	route("DELETE "+base+"/folders/{folderRecordId}", api.deleteGoogleDriveFolder)
}

func (api *pipesAPI) driveClient() googleDriveHTTP {
	if api.driveHTTP != nil {
		return api.driveHTTP
	}
	return &http.Client{Timeout: googleDriveHTTPTimeout}
}

func (api *pipesAPI) listGoogleDrives(r *http.Request, actor pipesActor) (any, int, error) {
	token, err := api.pipeAccessToken(r.Context(), actor, "google-drive")
	if err != nil {
		return nil, 0, err
	}
	drives, err := api.googleListSharedDrives(r.Context(), token)
	if err != nil {
		return nil, 0, err
	}
	out := []map[string]string{{"id": "root", "name": "My Drive", "kind": "my_drive"}}
	for _, drive := range drives {
		out = append(out, map[string]string{"id": drive.ID, "name": drive.Name, "kind": "shared_drive"})
	}
	return map[string]any{"drives": out}, http.StatusOK, nil
}

func parseGoogleDriveChildrenQuery(values url.Values) (googleDriveChildrenQuery, error) {
	invalid := pipesFailure(http.StatusBadRequest, "invalid_query", "Query parameters are invalid.")
	query := googleDriveChildrenQuery{
		folderID:  strings.TrimSpace(values.Get("folderId")),
		driveID:   strings.TrimSpace(values.Get("driveId")),
		pageToken: strings.TrimSpace(values.Get("pageToken")),
	}
	if query.folderID == "" {
		return query, invalid
	}
	if query.driveID == "root" {
		query.driveID = ""
	}
	for name, target := range map[string]*bool{
		"includeFiles":     &query.includeFiles,
		"showTranslations": &query.showTranslations,
	} {
		if !values.Has(name) {
			continue
		}
		switch values.Get(name) {
		case "true":
			*target = true
		case "false":
		default:
			return query, invalid
		}
	}
	if raw := strings.TrimSpace(values.Get("depth")); raw != "" {
		depth, err := strconv.Atoi(raw)
		if err != nil || depth < 0 || depth > googleDriveMaxFolderDepth {
			return query, invalid
		}
		query.depth = depth
	}
	return query, nil
}

func (api *pipesAPI) listGoogleDriveChildren(r *http.Request, actor pipesActor) (any, int, error) {
	query, err := parseGoogleDriveChildrenQuery(r.URL.Query())
	if err != nil {
		return nil, 0, err
	}
	token, err := api.pipeAccessToken(r.Context(), actor, "google-drive")
	if err != nil {
		return nil, 0, err
	}
	files, next, err := api.googleListFolderChildren(r.Context(), token, query)
	if err != nil {
		return nil, 0, err
	}
	items := googleDriveBrowseItems(files, query)
	return map[string]any{
		"items":         items,
		"nextPageToken": next,
		"truncated":     len(items) >= googleDriveMaxBrowserFiles,
	}, http.StatusOK, nil
}

// googleDriveBrowseItems says which files an import takes. Files a push named as translations are
// left out unless the caller asks for them.
func googleDriveBrowseItems(files []googleDriveFile, query googleDriveChildrenQuery) []googleDriveChild {
	items := make([]googleDriveChild, 0, len(files))
	for _, file := range files {
		isFolder := file.MimeType == googleDriveFolderMIME
		if !query.showTranslations && !isFolder && isNamedTranslationOutputFile(file.Name) {
			continue
		}
		size := file.sizeBytes()
		items = append(items, googleDriveChild{
			ID:           file.ID,
			Name:         file.Name,
			MimeType:     file.MimeType,
			Size:         size,
			ModifiedTime: file.ModifiedTime,
			IsFolder:     isFolder,
			Classification: classifyGoogleDriveItem(googleDriveItem{
				name:                   file.Name,
				mimeType:               file.MimeType,
				size:                   size,
				folderDepth:            query.depth,
				hideTranslationOutputs: !query.showTranslations,
			}),
		})
		if len(items) >= googleDriveMaxBrowserFiles {
			break
		}
	}
	return items
}

func (api *pipesAPI) listGoogleDriveFolders(r *http.Request, actor pipesActor) (any, int, error) {
	rows, err := api.pool.Query(r.Context(), `
        select id, organization_id, connected_by_workos_user_id, drive_id, folder_id, name, path_label, created_at
        from google_drive_folders
        where organization_id=$1
        order by created_at`, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	folders := make([]googleDriveFolderRecord, 0)
	for rows.Next() {
		var folder googleDriveFolderRecord
		var created time.Time
		if err := rows.Scan(&folder.ID, &folder.OrganizationID, &folder.ConnectedByWorkosUserID, &folder.DriveID, &folder.FolderID, &folder.Name, &folder.PathLabel, &created); err != nil {
			return nil, 0, err
		}
		folder.CreatedAt = formatPipesTime(created)
		folders = append(folders, folder)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	// Hand the connection back before the Drive lookups.
	rows.Close()
	token, err := api.pipeAccessToken(r.Context(), actor, "google-drive")
	if err != nil {
		// The saved folders still list when Google Drive is disconnected.
		slog.WarnContext(r.Context(), "google_drive_folder_metadata_skipped", "error", err)
		token = ""
	}
	api.addGoogleDriveFolderMetadata(r.Context(), token, folders)
	return map[string]any{"folders": folders}, http.StatusOK, nil
}

// addGoogleDriveFolderMetadata asks Drive what each saved item is. An item Drive does not answer
// for keeps a null mimeType and counts as a folder.
func (api *pipesAPI) addGoogleDriveFolderMetadata(ctx context.Context, token string, folders []googleDriveFolderRecord) {
	ctx, cancel := context.WithTimeout(ctx, googleDriveMetadataTimeout)
	defer cancel()
	var group errgroup.Group
	group.SetLimit(googleDriveMetadataConcurrency)
	for i := range folders {
		folder := &folders[i]
		folder.IsFolder = true
		if folder.FolderID == "root" {
			mime := googleDriveFolderMIME
			folder.MimeType = &mime
			continue
		}
		if token == "" {
			continue
		}
		group.Go(func() error {
			meta, err := api.googleGetFile(ctx, token, folder.FolderID)
			if err != nil {
				return nil //nolint:nilerr // the file type is extra detail; the list works without it
			}
			folder.MimeType = &meta.MimeType
			folder.IsFolder = meta.MimeType == googleDriveFolderMIME
			return nil
		})
	}
	_ = group.Wait()
}

func (api *pipesAPI) addGoogleDriveFolder(r *http.Request, actor pipesActor) (any, int, error) {
	var body struct {
		DriveID   *string `json:"driveId"`
		FolderID  string  `json:"folderId"`
		Name      string  `json:"name"`
		PathLabel string  `json:"pathLabel"`
	}
	if err := readPipesJSON(r, &body); err != nil {
		return nil, 0, err
	}
	folderID := strings.TrimSpace(body.FolderID)
	// name and pathLabel may be left out: the folder takes its name from Drive.
	if folderID == "" ||
		utf16Length(strings.TrimSpace(body.Name)) > googleDriveMaxFolderNameLength ||
		utf16Length(strings.TrimSpace(body.PathLabel)) > googleDriveMaxPathLabelLength {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_payload", "Folder payload is invalid.")
	}
	token, err := api.pipeAccessToken(r.Context(), actor, "google-drive")
	if err != nil {
		return nil, 0, err
	}
	meta, err := api.googleGetFile(r.Context(), token, folderID)
	if err != nil {
		return nil, 0, err
	}
	if meta.MimeType != googleDriveFolderMIME && folderID != "root" {
		file := classifyGoogleDriveItem(googleDriveItem{name: meta.Name, mimeType: meta.MimeType, size: meta.Size})
		if file.Status != googleDriveStatusSupported {
			return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_payload", "This file type or size can't be translated.")
		}
	}
	pathLabel := strings.TrimSpace(body.PathLabel)
	segments := strings.FieldsFunc(pathLabel, func(r rune) bool { return r == '/' })
	if len(segments) > 0 {
		segments[len(segments)-1] = meta.Name
		pathLabel = strings.Join(segments, "/")
	} else {
		pathLabel = meta.Name
	}
	driveID := strings.TrimSpace(ptrString(body.DriveID))
	if driveID == "" {
		driveID = strings.TrimSpace(meta.DriveID)
	}
	var driveValue any
	if driveID != "" && driveID != "root" {
		driveValue = driveID
	}
	var (
		id          string
		createdAt   time.Time
		storedDrive *string
	)
	err = api.pool.QueryRow(r.Context(), `
        insert into google_drive_folders (
            organization_id, connected_by_workos_user_id, drive_id, folder_id, name, path_label
        ) values ($1, $2, $3, $4, $5, $6)
        on conflict (organization_id, folder_id) do nothing
        returning id, drive_id, created_at`,
		actor.organizationID, actor.workosUserID, driveValue, folderID, meta.Name, pathLabel,
	).Scan(&id, &storedDrive, &createdAt)
	if isNoRows(err) {
		return map[string]any{"folder": nil, "alreadyExists": true}, http.StatusOK, nil
	}
	if err != nil {
		return nil, 0, err
	}
	mime := meta.MimeType
	if folderID == "root" {
		mime = googleDriveFolderMIME
	}
	return map[string]any{
		"folder": googleDriveFolderRecord{
			ID:                      id,
			OrganizationID:          actor.organizationID,
			ConnectedByWorkosUserID: actor.workosUserID,
			DriveID:                 storedDrive,
			FolderID:                folderID,
			Name:                    meta.Name,
			PathLabel:               pathLabel,
			CreatedAt:               formatPipesTime(createdAt),
			MimeType:                &mime,
			IsFolder:                mime == googleDriveFolderMIME,
		},
		"alreadyExists": false,
	}, http.StatusCreated, nil
}

func (api *pipesAPI) deleteGoogleDriveFolder(r *http.Request, actor pipesActor) (any, int, error) {
	folderRecordID := strings.TrimSpace(r.PathValue("folderRecordId"))
	if _, err := uuid.Parse(folderRecordID); err != nil {
		return nil, 0, pipesFailure(http.StatusBadRequest, "invalid_folder_id", "Folder id is invalid.")
	}
	_, err := api.pool.Exec(r.Context(), `
        delete from google_drive_folders where organization_id=$1 and id=$2`,
		actor.organizationID, folderRecordID)
	if err != nil {
		return nil, 0, err
	}
	return nil, http.StatusNoContent, nil
}

func (api *pipesAPI) googleListSharedDrives(ctx context.Context, token string) ([]googleSharedDrive, error) {
	out := make([]googleSharedDrive, 0)
	pageToken := ""
	for {
		query := url.Values{"pageSize": {"100"}, "fields": {"nextPageToken,drives(id,name)"}}
		if pageToken != "" {
			query.Set("pageToken", pageToken)
		}
		body, reason, err := api.googleFetch(ctx, token, "/drives?"+query.Encode())
		if reason == "insufficientPermissions" {
			// Shared drives need a wider scope than drive.file, which is often all WorkOS grants.
			// My Drive still works, so this is not a failure.
			return []googleSharedDrive{}, nil
		}
		if err != nil {
			return nil, err
		}
		var parsed struct {
			Drives        []googleSharedDrive `json:"drives"`
			NextPageToken string              `json:"nextPageToken"`
		}
		if err := json.Unmarshal(body, &parsed); err != nil {
			return nil, pipesFailure(http.StatusServiceUnavailable, "google_drive_api_error", "Google Drive did not return drives.")
		}
		for _, drive := range parsed.Drives {
			drive.ID, drive.Name = strings.TrimSpace(drive.ID), strings.TrimSpace(drive.Name)
			if drive.ID != "" && drive.Name != "" {
				out = append(out, drive)
			}
		}
		if parsed.NextPageToken == "" || parsed.NextPageToken == pageToken {
			return out, nil
		}
		pageToken = parsed.NextPageToken
	}
}

func (api *pipesAPI) googleListFolderChildren(ctx context.Context, token string, query googleDriveChildrenQuery) ([]googleDriveFile, *string, error) {
	q := fmt.Sprintf("'%s' in parents and trashed=false", escapeGoogleDriveQuery(query.folderID))
	if !query.includeFiles {
		q += fmt.Sprintf(" and mimeType='%s'", googleDriveFolderMIME)
	}
	values := url.Values{
		"q":                         {q},
		"fields":                    {"nextPageToken,files(id,name,mimeType,size,modifiedTime)"},
		"pageSize":                  {strconv.Itoa(googleDriveBrowsePageSize)},
		"supportsAllDrives":         {"true"},
		"includeItemsFromAllDrives": {"true"},
		"corpora":                   {"user"},
	}
	if query.driveID != "" {
		values.Set("corpora", "drive")
		values.Set("driveId", query.driveID)
	}
	if query.pageToken != "" {
		values.Set("pageToken", query.pageToken)
	}
	body, err := api.googleGET(ctx, token, "/files?"+values.Encode())
	if err != nil {
		return nil, nil, err
	}
	var parsed struct {
		Files         []googleDriveFile `json:"files"`
		NextPageToken string            `json:"nextPageToken"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, nil, pipesFailure(http.StatusServiceUnavailable, "google_drive_api_error", "Google Drive did not return folders.")
	}
	files := make([]googleDriveFile, 0, len(parsed.Files))
	for _, file := range parsed.Files {
		if file.normalize() {
			files = append(files, file)
		}
	}
	if parsed.NextPageToken == "" {
		return files, nil, nil
	}
	return files, &parsed.NextPageToken, nil
}

func (api *pipesAPI) googleGetFile(ctx context.Context, token, fileID string) (googleDriveFileMeta, error) {
	values := url.Values{
		"fields":            {"id,name,mimeType,size,driveId"},
		"supportsAllDrives": {"true"},
	}
	body, err := api.googleGET(ctx, token, "/files/"+url.PathEscape(fileID)+"?"+values.Encode())
	if err != nil {
		return googleDriveFileMeta{}, err
	}
	var parsed googleDriveFile
	if err := json.Unmarshal(body, &parsed); err != nil || !parsed.normalize() {
		return googleDriveFileMeta{}, pipesFailure(http.StatusServiceUnavailable, "google_drive_api_error", "Google Drive did not return that folder.")
	}
	return googleDriveFileMeta{ID: parsed.ID, Name: parsed.Name, MimeType: parsed.MimeType, Size: parsed.sizeBytes(), DriveID: parsed.DriveID}, nil
}

func (api *pipesAPI) googleGET(ctx context.Context, token, path string) ([]byte, error) {
	body, _, err := api.googleFetch(ctx, token, path)
	return body, err
}

// googleFetch also returns the reason Google gives for refusing a request.
func (api *pipesAPI) googleFetch(ctx context.Context, token, path string) ([]byte, string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, googleDriveAPIBase+path, nil)
	if err != nil {
		return nil, "", err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	resp, err := api.driveClient().Do(req)
	if err != nil {
		return nil, "", pipesFailure(http.StatusServiceUnavailable, "google_drive_api_error", "Could not reach Google Drive.")
	}
	defer func() { _ = resp.Body.Close() }()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return body, "", nil
	}
	reason := googleDriveErrorReason(body)
	switch {
	case resp.StatusCode == http.StatusNotFound:
		return nil, reason, pipesFailure(http.StatusNotFound, "google_drive_folder_not_found", "That Google Drive folder was not found.")
	case reason == "accessNotConfigured":
		return nil, reason, pipesFailure(http.StatusServiceUnavailable, "google_drive_api_not_enabled", googleDriveAPINotEnabledMessage)
	}
	return nil, reason, pipesFailure(http.StatusServiceUnavailable, "google_drive_api_error", "Google Drive rejected the request.")
}

func googleDriveErrorReason(body []byte) string {
	var parsed struct {
		Error struct {
			Errors []struct {
				Reason string `json:"reason"`
			} `json:"errors"`
		} `json:"error"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil || len(parsed.Error.Errors) == 0 {
		return ""
	}
	return strings.TrimSpace(parsed.Error.Errors[0].Reason)
}

// escapeGoogleDriveQuery escapes the backslash first, so a value cannot close the quoted string.
func escapeGoogleDriveQuery(value string) string {
	return strings.NewReplacer(`\`, `\\`, `'`, `\'`).Replace(value)
}

func ptrString(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}
