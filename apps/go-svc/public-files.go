package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/jackc/pgx/v5"
)

// Public file routes for personal access tokens and registered agents: uploading a source file,
// downloading a stored file or a file's translation in one language, sending a file's approved
// translations to another project as its source, and public media. They used to be the web app's
// Hono routes under /api/v1 and /api/public/media, which now hand requests here; the paths,
// bodies, status codes and error codes are theirs (HL-920).

const (
	// publicUploadFileBytes is the platform's 25 MiB source file limit.
	publicUploadFileBytes = 25 << 20
	// publicUploadBodyBytes leaves room for the form's other fields and part headers.
	publicUploadBodyBytes = publicUploadFileBytes + 1<<20
	// publicUploadTimeout covers reading a large body from a slow client, storing it and, for a
	// project of another TMS, sending it there.
	publicUploadTimeout   = 10 * time.Minute
	publicUploadFieldSize = 4 << 10
	// publicUploadSurface marks versions uploaded through the public API.
	publicUploadSurface = "public_api"
	// publicMediaCacheControl: a stored file's ID never names other bytes, so caches keep it.
	publicMediaCacheControl = "public, max-age=31536000, immutable"
	// publicDownloadSecurityPolicy keeps a downloaded file from running in the API's origin.
	publicDownloadSecurityPolicy = "default-src 'none'; sandbox;"
)

// publicUploadFieldLimits are the form's text fields and their longest values (uploadBodySchema in
// the web app). Other fields are ignored, as they were there.
var publicUploadFieldLimits = map[string]int{
	"projectId": 512, "sourcePath": 2048, "sourceHash": 256, "commitSha": 256, "workflowRunId": 256,
	"sourceLocale": 32, "format": 64, "branch": 256, "keepApproved": 5, "deleteMissingKeys": 5,
}

var (
	errPublicUploadTooLarge = errors.New("upload too large")
	errPublicUploadInvalid  = errors.New("invalid upload form")
)

type publicFilesAPI struct {
	auth     *publicAPIAuth
	projects *projectAPI
}

type publicFileHandler func(http.ResponseWriter, *http.Request, projectActor) error

func (api *publicFilesAPI) register(mux *http.ServeMux) {
	routes := []struct {
		pattern, permission string
		timeout             time.Duration
		handler             publicFileHandler
	}{
		{"POST /v1/files", "files:write", publicUploadTimeout, api.upload},
		// Downloads set their own deadlines from the file's size (streamPublicFile).
		{"GET /v1/files/{fileId}/download", "files:read", storedFileTransferMaxTimeout, api.downloadStoredFile},
		{"GET /v1/projects/{projectId}/files/download", "files:read", storedFileTransferMaxTimeout, api.downloadFileVariant},
		{"GET /v1/projects/{projectId}/images/download", "files:read", storedFileTransferMaxTimeout, api.downloadImageVariant},
		{"POST /v1/projects/{projectId}/files/translation-source", "files:write", projectWorkflowTimeout + time.Minute, api.sendTranslationAsSource},
	}
	for _, route := range routes {
		protected := api.auth.middleware(api.auth.requirePermission(route.permission, api.handle(route.handler)))
		timeout := route.timeout
		mux.Handle(route.pattern, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			ctx, cancel := context.WithTimeout(r.Context(), timeout)
			defer cancel()
			protected.ServeHTTP(w, r.WithContext(ctx))
		}))
	}
	mux.Handle("GET /media/{fileId}", http.HandlerFunc(api.media))
}

func (api *publicFilesAPI) handle(fn publicFileHandler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		principal, ok := publicAPIPrincipalFrom(r.Context())
		if !ok {
			api.auth.writeError(w, r, "auth", publicAPIAuthenticationRequired())
			return
		}
		if api.projects == nil || api.projects.pool == nil {
			api.auth.writeError(w, r, "store", publicJobsUnavailable())
			return
		}
		if err := fn(w, r, publicActor(principal)); err != nil {
			writePublicJobWriteError(w, r, "file", err)
		}
	})
}

// publicProject is a project the credential's owner can open through their teams, as the web
// app's getAccessibleProjectForApiKey: of any source.
type publicProject struct {
	id, source   string
	sourceLocale *string
}

func publicProjectNotFound() error {
	return &projectError{status: http.StatusNotFound, code: "project_not_found"}
}

// publicProjectWriteForbidden refuses a credential whose owner's role may not change projects.
func publicProjectWriteForbidden() error {
	return projectFailure(http.StatusForbidden, "forbidden", "Missing required role permission: projects:write")
}

func (api *publicFilesAPI) project(ctx context.Context, actor projectActor, raw string, notFound error) (publicProject, error) {
	projectID, ok := jobProjectIDParam(raw)
	if !ok {
		return publicProject{}, notFound
	}
	var project publicProject
	err := api.projects.pool.QueryRow(ctx, `
        select p.id, p.source::text, p.source_locale from projects p
        where p.id = $1 and p.organization_id = $2 and `+formatQaProjectTeamAccessSQL(3, 4, 2),
		projectID, actor.organizationID, actor.canReadAllTeams(), actor.userID,
	).Scan(&project.id, &project.source, &project.sourceLocale)
	if errors.Is(err, pgx.ErrNoRows) {
		return publicProject{}, notFound
	}
	if err != nil {
		return publicProject{}, fmt.Errorf("load public project: %w", err)
	}
	return project, nil
}

func (api *publicFilesAPI) storedFilesOrUnavailable() (*storedFileService, error) {
	if api.projects.storedFiles == nil {
		return nil, projectFailure(http.StatusServiceUnavailable, "object_storage_unavailable", "Object storage is unavailable")
	}
	return api.projects.storedFiles, nil
}

// publicSourceUpload is the form of POST /v1/files.
type publicSourceUpload struct {
	projectID, sourcePath, sourceHash, commitSHA, workflowRunID string
	sourceLocale, format, branch                                string
	keepApproved, deleteMissingKeys                             bool
	filename, contentType                                       string
	content                                                     []byte
}

// readPublicSourceUpload reads the multipart form: its known text fields and its one non-empty
// `file` part. A blank field counts as missing: the CLI always sends commitSha and workflowRunId,
// and both are blank outside GitHub Actions.
func readPublicSourceUpload(r *http.Request) (publicSourceUpload, error) {
	mediaType, params, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "multipart/form-data" || params["boundary"] == "" {
		return publicSourceUpload{}, errPublicUploadInvalid
	}
	reader, err := r.MultipartReader()
	if err != nil {
		return publicSourceUpload{}, errPublicUploadInvalid
	}
	fields := map[string]string{}
	var upload publicSourceUpload
	for {
		part, err := reader.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return publicSourceUpload{}, publicUploadReadError(err)
		}
		name := part.FormName()
		if name == "file" && part.FileName() != "" {
			content, err := io.ReadAll(io.LimitReader(part, publicUploadFileBytes+1))
			if err != nil {
				return publicSourceUpload{}, publicUploadReadError(err)
			}
			if len(content) > publicUploadFileBytes {
				return publicSourceUpload{}, errPublicUploadTooLarge
			}
			// The first non-empty file is the upload, as in the web app.
			if len(content) > 0 && upload.content == nil {
				upload.content, upload.filename, upload.contentType = content, part.FileName(), part.Header.Get("Content-Type")
			}
			continue
		}
		limit, known := publicUploadFieldLimits[name]
		value, err := io.ReadAll(io.LimitReader(part, publicUploadFieldSize+1))
		if err != nil {
			return publicSourceUpload{}, publicUploadReadError(err)
		}
		if !known {
			continue
		}
		if _, repeated := fields[name]; repeated || len(value) > publicUploadFieldSize || !utf8.Valid(value) {
			return publicSourceUpload{}, errPublicUploadInvalid
		}
		text := strings.TrimSpace(string(value))
		if utf16Length(text) > limit {
			return publicSourceUpload{}, errPublicUploadInvalid
		}
		fields[name] = text
	}
	upload.projectID = fields["projectId"]
	upload.sourcePath = fields["sourcePath"]
	upload.sourceHash = fields["sourceHash"]
	upload.commitSHA = fields["commitSha"]
	upload.workflowRunID = fields["workflowRunId"]
	upload.sourceLocale = fields["sourceLocale"]
	upload.format = fields["format"]
	upload.branch = fields["branch"]
	for name, target := range map[string]*bool{"keepApproved": &upload.keepApproved, "deleteMissingKeys": &upload.deleteMissingKeys} {
		switch fields[name] {
		case "", "false":
		case "true":
			*target = true
		default:
			return publicSourceUpload{}, errPublicUploadInvalid
		}
	}
	if _, ok := jobProjectIDParam(upload.projectID); !ok || upload.sourcePath == "" || upload.content == nil {
		return publicSourceUpload{}, errPublicUploadInvalid
	}
	if upload.filename = uploadFilename(upload.filename); upload.filename == "" {
		upload.filename = uploadFilename(upload.sourcePath)
	}
	if upload.filename == "" {
		return publicSourceUpload{}, errPublicUploadInvalid
	}
	if upload.contentType = strings.TrimSpace(upload.contentType); upload.contentType == "" {
		upload.contentType = "application/octet-stream"
	}
	return upload, nil
}

func publicUploadReadError(err error) error {
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return errPublicUploadTooLarge
	}
	return errPublicUploadInvalid
}

func publicUploadTooLarge() error {
	return &projectError{status: http.StatusRequestEntityTooLarge, code: "file_upload_too_large"}
}

func publicUploadInvalid() error {
	return &projectError{status: http.StatusBadRequest, code: "invalid_file_payload"}
}

// upload stores a source file. A native project records it as the newest version of its path and
// starts reading its strings; a project of another TMS sends it there, through the web app, which
// holds those providers' clients and credentials.
//
// It needs the role the Files page asks for: a translator's or reviewer's key may hold files:write.
func (api *publicFilesAPI) upload(w http.ResponseWriter, r *http.Request, actor projectActor) error {
	if !actor.canMutateProjects() {
		return publicProjectWriteForbidden()
	}
	if r.ContentLength > publicUploadBodyBytes {
		return publicUploadTooLarge()
	}
	// The server-wide deadlines count from the request; a large body takes longer.
	setStoredFileTransferDeadlines(w, publicUploadBodyBytes, true)
	r.Body = http.MaxBytesReader(w, r.Body, publicUploadBodyBytes)
	upload, err := readPublicSourceUpload(r)
	switch {
	case errors.Is(err, errPublicUploadTooLarge):
		return publicUploadTooLarge()
	case err != nil:
		return publicUploadInvalid()
	}
	if _, ok := nativejob.FileFormatOf(upload.sourcePath); !ok {
		return projectFailureDetails(http.StatusBadRequest, "unsupported_translation_source_file", "",
			map[string]any{"filename": upload.sourcePath})
	}
	ctx := r.Context()
	project, err := api.project(ctx, actor, upload.projectID, publicProjectNotFound())
	if err != nil {
		return err
	}
	files, err := api.storedFilesOrUnavailable()
	if err != nil {
		return err
	}

	var body map[string]any
	if project.source == "native" {
		body, err = api.uploadNative(ctx, actor, project, files, upload)
	} else {
		body, err = api.uploadToProvider(ctx, actor, project, files, upload)
	}
	if err != nil {
		return err
	}
	writePublicJobJSONStatus(w, http.StatusCreated, map[string]any{"file": body})
	return nil
}

// uploadedBy is who a stored file was created by: nobody for a key, which acts as its owner.
func uploadedBy(actor projectActor) *string {
	if actor.credentialKind == "api_key" {
		return nil
	}
	return &actor.userID
}

func (api *publicFilesAPI) uploadNative(ctx context.Context, actor projectActor, project publicProject, files *storedFileService, upload publicSourceUpload) (map[string]any, error) {
	if err := refuseArchivedProject(ctx, api.projects.pool, project.id); err != nil {
		return nil, err
	}
	if _, err := api.projects.writableProjectBranch(ctx, actor, project.id, upload.branch); err != nil {
		return nil, err
	}
	location, err := files.writeLocation("")
	if err != nil {
		return nil, err
	}
	record, err := files.Create(ctx, storedFileCreateInput{
		OrganizationID: actor.organizationID, ProjectID: &project.id, CreatedByUserID: uploadedBy(actor),
		Role: "source", SourceKind: "repository_file", Filename: upload.filename,
		ContentType: upload.contentType, Body: bytes.NewReader(upload.content), Size: int64(len(upload.content)),
		Metadata: map[string]any{
			"sourcePath": upload.sourcePath, "sourceHash": nonBlank(upload.sourceHash),
			"commitSha": nonBlank(upload.commitSHA), "workflowRunId": nonBlank(upload.workflowRunID),
			"uploadSurface": publicUploadSurface,
		},
		LocationID: location,
	})
	if err != nil {
		return nil, uploadClaimFailure(err)
	}
	version, maybeCommitted, err := api.projects.recordSourceVersion(ctx, actor, sourceVersionInput{
		NewSourceVersion: nativejob.NewSourceVersion{
			ProjectID: project.id, SourcePath: upload.sourcePath, Branch: upload.branch,
			SourceHash: upload.sourceHash, CommitSHA: upload.commitSHA, WorkflowRunID: upload.workflowRunID,
			UploadSurface: publicUploadSurface, KeepApproved: upload.keepApproved, DeleteMissingKeys: upload.deleteMissingKeys,
		},
		file: record,
	})
	if err != nil {
		if !maybeCommitted {
			api.projects.removeStoredFile(record)
		}
		return nil, err
	}
	api.projects.announceSourceVersion(ctx, actor, project.id, upload.sourcePath, record, version.ID)
	return map[string]any{
		"id": record.ID, "sourceFileVersionId": version.ID, "filename": record.Filename,
		"contentType": record.ContentType, "byteSize": record.ByteSize, "sha256": record.SHA256,
		"destination": "native",
	}, nil
}

// uploadToProvider stores the file for the web app to send to the project's TMS, then removes it:
// the provider keeps the file, and nothing here points at it.
func (api *publicFilesAPI) uploadToProvider(ctx context.Context, actor projectActor, project publicProject, files *storedFileService, upload publicSourceUpload) (map[string]any, error) {
	location, err := files.writeLocation("")
	if err != nil {
		return nil, err
	}
	record, err := files.Create(ctx, storedFileCreateInput{
		OrganizationID: actor.organizationID, ProjectID: &project.id, CreatedByUserID: uploadedBy(actor),
		Role: "source", SourceKind: "tms_file", Filename: upload.filename,
		ContentType: upload.contentType, Body: bytes.NewReader(upload.content), Size: int64(len(upload.content)),
		Metadata:   map[string]any{"sourcePath": upload.sourcePath, "uploadSurface": publicUploadSurface},
		LocationID: location,
	})
	if err != nil {
		return nil, uploadClaimFailure(err)
	}
	defer api.projects.removeStoredFile(record)
	var apiKeyID any
	if actor.credentialKind == "api_key" {
		apiKeyID = actor.credentialID
	}
	answer, _, err := callProjectWorkflow(ctx, "tms_source_upload", workflowPayload(actor, project.id, map[string]any{
		"storedFileId": record.ID, "sourcePath": upload.sourcePath, "sourceHash": nonBlank(upload.sourceHash),
		"commitSha": nonBlank(upload.commitSHA), "workflowRunId": nonBlank(upload.workflowRunID),
		"sourceLocale": nonBlank(upload.sourceLocale), "format": nonBlank(upload.format),
		"branch": nonBlank(upload.branch), "apiKeyId": apiKeyID,
	}))
	if err != nil {
		return nil, err
	}
	result, _ := answer.(map[string]any)
	file, ok := result["file"].(map[string]any)
	if !ok {
		return nil, errors.New("tms source upload: unexpected answer")
	}
	file["destination"] = "external_tms"
	return file, nil
}

// downloadStoredFile streams a stored file the credential's owner can open, as an attachment.
func (api *publicFilesAPI) downloadStoredFile(w http.ResponseWriter, r *http.Request, actor projectActor) error {
	notFound := &projectError{status: http.StatusNotFound, code: "file_not_found"}
	fileID, ok := jobIDParam(r.PathValue("fileId"))
	if !ok {
		return notFound
	}
	files, err := api.storedFilesOrUnavailable()
	if err != nil {
		return err
	}
	record, err := files.Load(r.Context(), actor.organizationID, fileID)
	if errors.Is(err, errStoredFileNotFound) {
		return notFound
	}
	if err != nil {
		return err
	}
	if err := api.projects.requireStoredFileAccess(r, actor, record); err != nil {
		var failure *projectError
		if errors.As(err, &failure) {
			return notFound
		}
		return err
	}
	held, err := jobOutputHeldForReview(r.Context(), api.projects.pool, actor.organizationID, fileID)
	if err != nil {
		return err
	}
	if held {
		return projectFailure(http.StatusConflict, "translations_need_review", jobOutputHeldMessage)
	}
	return streamPublicFile(w, r, files, record, notFound, "attachment", record.Filename, nil)
}

// streamPublicFile writes a stored file's bytes with the headers the web app's downloads had.
func streamPublicFile(w http.ResponseWriter, r *http.Request, files *storedFileService, record storedFileRecord, notFound error, disposition, filename string, extra map[string]string) error {
	body, info, err := files.Open(r.Context(), record)
	if errors.Is(err, objectstore.ErrNotFound) {
		return notFound
	}
	if err != nil {
		return err
	}
	defer func() { _ = body.Close() }()
	contentType := strings.TrimSpace(info.ContentType)
	if contentType == "" {
		contentType = strings.TrimSpace(record.ContentType)
	}
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	header := w.Header()
	header.Set("Content-Type", contentType)
	header.Set("Content-Disposition", disposition+"; filename*=UTF-8''"+encodeURIComponent(filename))
	header.Set("Content-Security-Policy", publicDownloadSecurityPolicy)
	header.Set("X-Content-Type-Options", "nosniff")
	if disposition == "attachment" {
		header.Set("X-Download-Options", "noopen")
	}
	for name, value := range extra {
		header.Set(name, value)
	}
	size := info.Size
	if size <= 0 {
		size = record.ByteSize
	}
	if info.Size > 0 {
		header.Set("Content-Length", strconv.FormatInt(info.Size, 10))
	}
	setStoredFileTransferDeadlines(w, size, false)
	w.WriteHeader(http.StatusOK)
	// A failure after the headers cannot become a JSON error.
	if _, err := io.Copy(w, body); err != nil {
		panic(http.ErrAbortHandler)
	}
	return nil
}

func (api *publicFilesAPI) downloadFileVariant(w http.ResponseWriter, r *http.Request, actor projectActor) error {
	return api.downloadVariant(w, r, actor, projectFailure(http.StatusNotFound, "file_variant_not_found",
		"No file is available for this source path and locale."))
}

func (api *publicFilesAPI) downloadImageVariant(w http.ResponseWriter, r *http.Request, actor projectActor) error {
	return api.downloadVariant(w, r, actor, projectFailure(http.StatusNotFound, "image_variant_not_found",
		"No image variant is available for this source path and locale."))
}

// downloadVariant streams the file saved as a source file's translation in one language, whatever
// its review status unless the project's delivery requirement asks for more: images, documents,
// office files and video are translated as whole files.
// Other query parameters, such as the branch the CLI sends, are ignored as they were.
func (api *publicFilesAPI) downloadVariant(w http.ResponseWriter, r *http.Request, actor projectActor, notFound error) error {
	ctx := r.Context()
	projectID, ok := jobProjectIDParam(r.PathValue("projectId"))
	if !ok {
		return publicProjectNotFound()
	}
	query := r.URL.Query()
	sourcePath := strings.TrimSpace(query.Get("sourcePath"))
	locale := strings.TrimSpace(query.Get("locale"))
	if sourcePath == "" || utf16Length(sourcePath) > 2048 || locale == "" || utf16Length(locale) > 32 {
		return &projectError{status: http.StatusBadRequest, code: "invalid_image_payload"}
	}
	project, err := api.project(ctx, actor, projectID, publicProjectNotFound())
	if err != nil {
		return err
	}
	files, err := api.storedFilesOrUnavailable()
	if err != nil {
		return err
	}
	table := "project_image_variants"
	if format, _ := nativejob.FileFormatOf(sourcePath); format == "mp4" {
		table = "project_video_variants"
	}
	requirement, err := loadDeliveryRequirement(ctx, api.projects.pool, actor.organizationID, project.id)
	if err != nil {
		return err
	}
	var storedFileID *string
	err = api.projects.pool.QueryRow(ctx, `
        select stored_file_id from `+table+` w
        where w.organization_id = $1 and w.project_id = $2 and w.source_path = $3 and w.target_locale = $4
            and `+fileVariantDeliverableSQL(requirement)+`
        limit 1`, actor.organizationID, project.id, sourcePath, locale).Scan(&storedFileID)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && storedFileID == nil) {
		return notFound
	}
	if err != nil {
		return fmt.Errorf("load file variant: %w", err)
	}
	record, err := files.Load(ctx, actor.organizationID, *storedFileID)
	if errors.Is(err, errStoredFileNotFound) {
		return notFound
	}
	if err != nil {
		return err
	}
	return streamPublicFile(w, r, files, record, notFound, "attachment", variantDownloadName(sourcePath, locale), nil)
}

// variantDownloadName: `guide.docx` in `de-DE` downloads as `guide-de-DE.docx`.
func variantDownloadName(sourcePath, locale string) string {
	extension := path.Ext(sourcePath)
	base := strings.TrimSuffix(path.Base(sourcePath), extension)
	if !strings.HasSuffix(base, "-"+locale) {
		base += "-" + locale
	}
	return base + extension
}

// media serves a stored file marked as public media (an image or MP4 a workflow made public), to
// anyone, with no credential. File IDs never name other bytes, so caches keep it a year.
func (api *publicFilesAPI) media(w http.ResponseWriter, r *http.Request) {
	notFound := &projectError{status: http.StatusNotFound, code: "not_found", message: "File not found"}
	fileID := strings.TrimSpace(r.PathValue("fileId"))
	if fileID == "" || utf16Length(fileID) > 128 {
		writePublicJobWriteError(w, r, "media", notFound)
		return
	}
	if api.projects == nil || api.projects.pool == nil || api.projects.storedFiles == nil {
		writePublicJobWriteError(w, r, "media", projectFailure(http.StatusServiceUnavailable, "object_storage_unavailable", "Object storage is unavailable"))
		return
	}
	var organizationID, contentType, sha256 string
	var public bool
	err := api.projects.pool.QueryRow(r.Context(), `
        select organization_id, content_type, sha256, coalesce(metadata->'publicMedia' = 'true'::jsonb, false)
        from stored_files where id = $1`, fileID).Scan(&organizationID, &contentType, &sha256, &public)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !isPublicMedia(public, contentType)) {
		writePublicJobWriteError(w, r, "media", notFound)
		return
	}
	if err != nil {
		writePublicJobWriteError(w, r, "media", err)
		return
	}
	etag := `"` + sha256 + `"`
	if match := r.Header.Get("If-None-Match"); match != "" && match == etag {
		w.Header().Set("ETag", etag)
		w.Header().Set("Cache-Control", publicMediaCacheControl)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.WriteHeader(http.StatusNotModified)
		return
	}
	record, err := api.projects.storedFiles.Load(r.Context(), organizationID, fileID)
	if errors.Is(err, errStoredFileNotFound) {
		writePublicJobWriteError(w, r, "media", notFound)
		return
	}
	if err != nil {
		writePublicJobWriteError(w, r, "media", err)
		return
	}
	err = streamPublicFile(w, r, api.projects.storedFiles, record, notFound, "inline", record.Filename, map[string]string{
		"Cache-Control": publicMediaCacheControl, "CDN-Cache-Control": publicMediaCacheControl, "ETag": etag,
	})
	if err != nil {
		writePublicJobWriteError(w, r, "media", err)
	}
}

// isPublicMedia: only files explicitly marked public, and only images and MP4 video.
func isPublicMedia(marked bool, contentType string) bool {
	contentType = strings.ToLower(contentType)
	return marked && (strings.HasPrefix(contentType, "image/") || contentType == "video/mp4")
}

// sendTranslationAsSource is the Files page's Use translation as source for scripts: the file's
// approved translations in the destination's source language become the destination's source
// file. A caller sees nothing before sending, so a file at that path that this file did not send
// is replaced only when the request names its version, which a refusal gives.
func (api *publicFilesAPI) sendTranslationAsSource(w http.ResponseWriter, r *http.Request, actor projectActor) error {
	ctx := r.Context()
	projectID, ok := jobProjectIDParam(r.PathValue("projectId"))
	if !ok {
		return publicProjectNotFound()
	}
	invalid := projectFailure(http.StatusBadRequest, "invalid_translation_as_source_payload", "Invalid request body")
	var body struct {
		SourcePath           *string `json:"sourcePath"`
		DestinationProjectID *string `json:"destinationProjectId"`
		ReplaceVersionID     *string `json:"replaceVersionId"`
	}
	decoder := json.NewDecoder(io.LimitReader(r.Body, 1<<20))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&body); err != nil || body.SourcePath == nil || body.DestinationProjectID == nil {
		return invalid
	}
	sourcePath := strings.TrimSpace(*body.SourcePath)
	destinationID, destinationOK := jobProjectIDParam(*body.DestinationProjectID)
	replaceVersionID := ""
	if body.ReplaceVersionID != nil {
		if _, err := uuid.Parse(*body.ReplaceVersionID); err != nil {
			return invalid
		}
		replaceVersionID = *body.ReplaceVersionID
	}
	if sourcePath == "" || utf16Length(sourcePath) > 2048 || !destinationOK {
		return invalid
	}
	if !actor.canMutateProjects() {
		return publicProjectWriteForbidden()
	}

	source, err := api.project(ctx, actor, projectID, publicProjectNotFound())
	if err != nil {
		return err
	}
	destination, err := api.project(ctx, actor, destinationID,
		projectFailure(http.StatusNotFound, "destination_project_not_found", "Project not found"))
	if err != nil {
		return err
	}
	if destination.sourceLocale == nil || *destination.sourceLocale == "" {
		return projectFailure(http.StatusBadRequest, "destination_source_locale_mismatch",
			"The destination's source language is not a target language of this project.")
	}
	if source.id == destination.id {
		return projectFailure(http.StatusBadRequest, "same_project", "The destination must be a different project.")
	}
	if source.source != "native" || destination.source != "native" {
		return projectFailure(http.StatusBadRequest, "project_not_native", "Both projects must store their files in the workspace.")
	}
	if err := refuseArchivedProject(ctx, api.projects.pool, destination.id); err != nil {
		return err
	}
	// A send always writes the destination's default branch.
	if _, err := api.projects.writableProjectBranch(ctx, actor, destination.id, ""); err != nil {
		return withCode(err, "protected_branch", "destination_branch_protected",
			"The destination's default branch is protected, so files cannot be sent to it.")
	}
	files, err := api.storedFilesOrUnavailable()
	if err != nil {
		return err
	}

	// The web app checks the translations and builds the file, answering refusals as this route
	// does (publicErrors); go-svc saves the version.
	answer, _, err := callProjectWorkflow(ctx, "translation_as_source_build", workflowPayload(actor, source.id, map[string]any{
		"sourcePath": sourcePath, "locale": *destination.sourceLocale, "destinationProjectId": destination.id,
		"replaceVersionId": nonBlank(replaceVersionID), "publicErrors": true,
	}))
	if err != nil {
		return err
	}
	var built struct {
		builtTranslationSource
		StringCount int `json:"stringCount"`
	}
	encoded, err := json.Marshal(answer)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(encoded, &built); err != nil || built.StoredFileID == "" || built.DestinationPath == "" {
		return errors.New("translation as source: unexpected build answer")
	}
	file, err := files.Load(ctx, actor.organizationID, built.StoredFileID)
	if err != nil {
		return fmt.Errorf("load built source file: %w", err)
	}
	if file.ProjectID == nil || *file.ProjectID != destination.id {
		return errors.New("translation as source: built file is not the destination's")
	}
	if len(built.ImportSettings) == 0 || string(built.ImportSettings) == "null" {
		built.ImportSettings = nil
	}
	version, maybeCommitted, err := api.projects.recordSourceVersion(ctx, actor, sourceVersionInput{
		NewSourceVersion: nativejob.NewSourceVersion{
			ProjectID: destination.id, SourcePath: built.DestinationPath, UploadSurface: translationAsSourceSurface,
		},
		file: file, importSettings: built.ImportSettings,
		// A file may have arrived there while this one was being built.
		check: func(ctx context.Context, tx pgx.Tx) error {
			return refuseReplacingDestination(ctx, tx, actor.organizationID, destination.id, built.builtTranslationSource, replaceVersionID)
		},
	})
	if err != nil {
		if !maybeCommitted {
			api.projects.removeStoredFile(file)
		}
		var failure *projectError
		if errors.As(err, &failure) && failure.code == "destination_file_replaced" {
			return projectFailureDetails(http.StatusConflict, "destination_file_replaced",
				"The destination's file at this path changed while sending. Send again.",
				map[string]any{"destinationFile": nil})
		}
		return withCode(err, "protected_branch", "destination_branch_protected",
			"The destination's default branch is protected, so files cannot be sent to it.")
	}
	api.projects.announceSourceVersion(ctx, actor, destination.id, built.DestinationPath, file, version.ID)
	slog.InfoContext(ctx, "public_translation_as_source_sent", "organization_id", actor.organizationID,
		"source_file_version_id", version.ID)
	writePublicJobJSONStatus(w, http.StatusCreated, map[string]any{"file": map[string]any{
		"destinationProjectId": destination.id, "sourcePath": nativejob.NormalizeSourcePath(built.DestinationPath),
		"sourceFileVersionId": version.ID, "stringCount": built.StringCount,
	}})
	return nil
}
