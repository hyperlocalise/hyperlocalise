package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

type recordingMemoryInterchangePublisher struct {
	messages []memoryInterchangeMessage
	err      error
}

func (p *recordingMemoryInterchangePublisher) Publish(_ context.Context, message memoryInterchangeMessage) error {
	if p.err != nil {
		return p.err
	}
	p.messages = append(p.messages, message)
	return nil
}

func (p *recordingMemoryInterchangePublisher) Ping(context.Context) error { return nil }

type signingObjectStore struct {
	*memory.Store
}

func (s signingObjectStore) PresignUpload(_ context.Context, input objectstore.Upload, ttl time.Duration) (objectstore.SignedRequest, error) {
	return objectstore.SignedRequest{
		URL:       "https://objects.test/upload/" + input.Key,
		Method:    http.MethodPut,
		ExpiresAt: time.Now().Add(ttl),
	}, nil
}

func (s signingObjectStore) PresignDownload(_ context.Context, key string, ttl time.Duration) (objectstore.SignedRequest, error) {
	return objectstore.SignedRequest{
		URL:       "https://objects.test/download/" + key,
		Method:    http.MethodGet,
		ExpiresAt: time.Now().Add(ttl),
	}, nil
}

func memoryObjectRegistry(t *testing.T) *objectstore.Registry {
	t.Helper()
	registry, err := objectstore.NewRegistry("r2-primary", map[string]objectstore.Store{
		"r2-primary": signingObjectStore{Store: memory.New()},
	})
	require.NoError(t, err)
	return registry
}

func TestCreateMemoryExportRequiresInterchange(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	id := scope.MustMemory(t, "", "Product TM")
	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/export?format=tmx"), "")
	require.Equal(t, http.StatusServiceUnavailable, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "memory_interchange_unavailable")
}

func TestCreateMemoryExportQueuesAttempt(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	publisher := &recordingMemoryInterchangePublisher{}
	api.interchange = publisher
	id := scope.MustMemory(t, "", "Product TM")

	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/export?format=csv&sourceLocale=en-US"), "")
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())

	var payload struct {
		AttemptID string `json:"attemptId"`
		Operation string `json:"operation"`
		Status    string `json:"status"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &payload))
	require.Equal(t, "export", payload.Operation)
	require.Equal(t, "queued", payload.Status)
	require.NotEmpty(t, payload.AttemptID)
	require.Len(t, publisher.messages, 1)
	require.Equal(t, 1, publisher.messages[0].SchemaVersion)
	require.Equal(t, payload.AttemptID, publisher.messages[0].AttemptID)
	require.Equal(t, "export", publisher.messages[0].Operation)

	var status, format string
	var options []byte
	err := scope.Pool.QueryRow(t.Context(), `select status, format, options from memory_import_attempts where id=$1`, payload.AttemptID).Scan(&status, &format, &options)
	require.NoError(t, err)
	require.Equal(t, "queued", status)
	require.Equal(t, "csv", format)
	var stored map[string]any
	require.NoError(t, json.Unmarshal(options, &stored))
	require.Equal(t, "en-US", stored["sourceLocale"])
	require.Equal(t, "csv", stored["format"])
}

func TestCreateMemorySelectionExport(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	publisher := &recordingMemoryInterchangePublisher{}
	api.interchange = publisher
	id := scope.MustMemory(t, "", "Product TM")
	path := scope.OrgPath("/translation-memories/" + id + "/entries/export/selection")
	entryID := "11111111-1111-4111-8111-11111111111a"

	for _, body := range []string{
		`{}`, `{"entryIds":[]}`, `{"entryIds":["x"]}`, `{"filters":{"unknown":"x"}}`, `{"filters":{"reviewStatus":"x"}}`,
		`{"entryIds":["` + entryID + `"],"filters":{}}`,
	} {
		rec := memoryRequest(api, scope, "POST", path+"?format=csv", body)
		require.Equal(t, http.StatusBadRequest, rec.Code, body)
	}
	require.Empty(t, publisher.messages)

	export := func(query, body string) map[string]any {
		t.Helper()
		rec := memoryRequest(api, scope, "POST", path+query, body)
		require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
		message := publisher.messages[len(publisher.messages)-1]
		// An older worker refuses this version instead of exporting the whole memory.
		require.Equal(t, 2, message.SchemaVersion)
		var options map[string]any
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select options from memory_import_attempts where id=$1`, message.AttemptID).Scan(&options))
		return options
	}
	options := export("?format=xliff&reviewStatus=approved&targetLocale=ja&filters=x", `{"entryIds":["`+strings.ToUpper(entryID)+`","`+entryID+`"]}`)
	require.Equal(t, map[string]any{"format": "xliff", "reviewStatus": "all", "entryIds": []any{entryID}}, options)
	options = export("?format=csv", `{"filters":{"search":" sign in ","targetLocale":"fr-FR"}}`)
	require.Equal(t, map[string]any{"format": "csv", "reviewStatus": "all", "filters": map[string]any{"search": "sign in", "targetLocale": "fr-FR"}}, options)
}

func TestCreateMemoryExportRejectsInvalidFormat(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	api.interchange = &recordingMemoryInterchangePublisher{}
	id := scope.MustMemory(t, "", "Product TM")
	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/export?format=docx"), "")
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	var count int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from memory_import_attempts where memory_id=$1`, id).Scan(&count))
	require.Equal(t, 0, count)
}

func TestCreateMemoryExportValidatesMetadataAndXLIFFLocalePair(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	api.interchange = &recordingMemoryInterchangePublisher{}
	id := scope.MustMemory(t, "", "Product TM")
	path := scope.OrgPath("/translation-memories/" + id + "/entries/export")

	rec := memoryRequest(api, scope, "POST", path+"?format=xlsx&metadata=keys,secrets", "")
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	rec = memoryRequest(api, scope, "POST", path+"?format=xliff&sourceLocale=en", "")
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "memory_export_locale_pair_required")

	for _, query := range []string{"format=xliff&sourceLocale=en&targetLocale=fr&metadata=none", "format=xlsx&metadata=keys,dates"} {
		rec = memoryRequest(api, scope, "POST", path+"?"+query, "")
		require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
	}
}

func TestCreateMemoryExportLimitsProjectNamesToVisibleProjects(t *testing.T) {
	visibleProjects := func(t *testing.T, role, query string) any {
		api, scope := memoryTestAPI(t, role)
		api.interchange = &recordingMemoryInterchangePublisher{}
		id := scope.MustMemory(t, "", "Product TM")
		rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/export?format=csv&"+query), "")
		require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
		var raw []byte
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select options from memory_import_attempts where memory_id=$1`, id).Scan(&raw))
		var options map[string]any
		require.NoError(t, json.Unmarshal(raw, &options))
		return options["visibleProjects"]
	}

	require.Equal(t, "all", visibleProjects(t, "admin", "metadata=project"))
	// A member without a team or a grant can name no project, whatever the query says.
	require.Empty(t, visibleProjects(t, "member", "metadata=project&visibleProjects=all"))
	require.Nil(t, visibleProjects(t, "member", "metadata=keys&visibleProjects=all"))
}

func TestInlineCSVImportIgnoresExternalKeys(t *testing.T) {
	candidates, issues, _ := parseMemoryImport("csv", "source_locale,target_locale,source_text,target_text,external_key\nen,fr,Home,Accueil,home:fr\n")
	require.Empty(t, issues)
	require.Len(t, candidates, 1)
	require.Nil(t, candidates[0].ExternalKey)
}

func TestCreateMemoryExportMarksFailedWhenPublishFails(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	api.interchange = &recordingMemoryInterchangePublisher{err: errors.New("sqs denied")}
	id := scope.MustMemory(t, "", "Product TM")
	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/export"), "")
	require.Equal(t, http.StatusInternalServerError, rec.Code, rec.Body.String())

	var status, failureCode string
	err := scope.Pool.QueryRow(t.Context(), `select status, failure_code from memory_import_attempts where memory_id=$1`, id).Scan(&status, &failureCode)
	require.NoError(t, err)
	require.Equal(t, "failed", status)
	require.Equal(t, "memory_interchange_enqueue_failed", failureCode)
}

func TestCreateMemoryExportWaitsForTheSweepWhenPublishFails(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	api.interchange = &recordingMemoryInterchangePublisher{err: errors.New("sqs denied")}
	api.operations = &recordingOperations{}
	id := scope.MustMemory(t, "", "Product TM")
	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/export"), "")
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
	var waiting bool
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select status='queued' and send_after > now() and queued_at is not null from memory_import_attempts where memory_id=$1`, id).Scan(&waiting))
	require.True(t, waiting)
}

func TestCreateMemoryExportAllowsMember(t *testing.T) {
	api, scope := memoryTestAPI(t, "member")
	api.interchange = &recordingMemoryInterchangePublisher{}
	id := scope.MustMemory(t, "", "Product TM")
	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/export"), "")
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
}

func TestFinalizeMemoryImportRejectsDryRun(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	api.interchange = &recordingMemoryInterchangePublisher{}
	id := scope.MustMemory(t, "", "Product TM")
	body := `{"attemptId":"` + uuid.NewString() + `","mode":"apply","dryRun":true}`
	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), body)
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "memory_import_dry_run_unsupported")
}

func TestFinalizeMemoryImportApplyRejectsCompletedAttempt(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	api.interchange = &recordingMemoryInterchangePublisher{}
	api.objects = memoryObjectRegistry(t)
	id := scope.MustMemory(t, "", "Product TM")
	attemptID := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
		insert into memory_import_attempts (
			id, organization_id, memory_id, created_by_user_id, operation, status, mode, format,
			source_object_location, source_object_key
		) values ($1,$2,$3,$4,'import','completed','apply','tmx','r2-primary','memory-interchange/done.tmx')`,
		attemptID, scope.OrganizationID, id, scope.UserID)
	require.NoError(t, err)

	body := `{"attemptId":"` + attemptID + `","mode":"apply"}`
	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), body)
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "memory_import_not_queueable")
}

func TestFinalizeMemoryImportRejectsMissingAndEmptyUploads(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	publisher := &recordingMemoryInterchangePublisher{}
	api.interchange = publisher
	registry := memoryObjectRegistry(t)
	api.objects = registry
	id := scope.MustMemory(t, "", "Product TM")

	missingID := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
		insert into memory_import_attempts (
			id, organization_id, memory_id, created_by_user_id, operation, status, mode, format, source_object_location, source_object_key
		) values ($1,$2,$3,$4,'import','upload_pending','apply','tmx','r2-primary','memory-interchange/missing.tmx')`,
		missingID, scope.OrganizationID, id, scope.UserID)
	require.NoError(t, err)
	missing := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), `{"attemptId":"`+missingID+`","mode":"apply"}`)
	require.Equal(t, http.StatusConflict, missing.Code, missing.Body.String())
	require.Contains(t, missing.Body.String(), "memory_import_upload_missing")

	emptyID := uuid.NewString()
	emptyKey := "memory-interchange/empty.tmx"
	_, err = scope.Pool.Exec(t.Context(), `
		insert into memory_import_attempts (
			id, organization_id, memory_id, created_by_user_id, operation, status, mode, format, source_object_location, source_object_key
		) values ($1,$2,$3,$4,'import','upload_pending','apply','tmx','r2-primary',$5)`,
		emptyID, scope.OrganizationID, id, scope.UserID, emptyKey)
	require.NoError(t, err)
	_, _, err = registry.Put(t.Context(), objectstore.PutInput{
		Key:         emptyKey,
		Body:        strings.NewReader(""),
		Size:        0,
		ContentType: "application/xml",
	})
	require.NoError(t, err)
	empty := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), `{"attemptId":"`+emptyID+`","mode":"apply"}`)
	require.Equal(t, http.StatusRequestEntityTooLarge, empty.Code, empty.Body.String())
	require.Contains(t, empty.Body.String(), "memory_import_upload_too_large")
	require.Empty(t, publisher.messages)
}

func TestFinalizeMemoryImportQueuesApplyWhenUploadExists(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	publisher := &recordingMemoryInterchangePublisher{}
	api.interchange = publisher
	registry := memoryObjectRegistry(t)
	api.objects = registry
	id := scope.MustMemory(t, "", "Product TM")
	attemptID := uuid.NewString()
	key := "memory-interchange/ready.tmx"
	_, err := scope.Pool.Exec(t.Context(), `
		insert into memory_import_attempts (
			id, organization_id, memory_id, created_by_user_id, operation, status, mode, format, source_object_location, source_object_key
		) values ($1,$2,$3,$4,'import','upload_pending','apply','tmx','r2-primary',$5)`,
		attemptID, scope.OrganizationID, id, scope.UserID, key)
	require.NoError(t, err)
	_, _, err = registry.Put(t.Context(), objectstore.PutInput{
		Key:         key,
		Body:        strings.NewReader("<tmx/>"),
		Size:        6,
		ContentType: "application/xml",
	})
	require.NoError(t, err)

	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), `{"attemptId":"`+attemptID+`","mode":"apply"}`)
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"status":"queued"`)
	require.Len(t, publisher.messages, 1)
	require.Equal(t, "import", publisher.messages[0].Operation)
	require.Equal(t, attemptID, publisher.messages[0].AttemptID)

	var status string
	var sourceByteSize *int32
	err = scope.Pool.QueryRow(t.Context(), `select status, source_byte_size from memory_import_attempts where id=$1`, attemptID).Scan(&status, &sourceByteSize)
	require.NoError(t, err)
	require.Equal(t, "queued", status)
	require.NotNil(t, sourceByteSize)
	require.Equal(t, int32(6), *sourceByteSize)
}

func TestFinalizeMemoryImportQueuesPreviewWhenUploadExists(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	publisher := &recordingMemoryInterchangePublisher{}
	api.interchange = publisher
	registry := memoryObjectRegistry(t)
	api.objects = registry
	id := scope.MustMemory(t, "", "Product TM")
	attemptID := uuid.NewString()
	key := "memory-interchange/preview.tmx"
	_, err := scope.Pool.Exec(t.Context(), `
		insert into memory_import_attempts (
			id, organization_id, memory_id, created_by_user_id, operation, status, mode, format,
			source_object_location, source_object_key
		) values ($1,$2,$3,$4,'import','upload_pending','apply','tmx','r2-primary',$5)`,
		attemptID, scope.OrganizationID, id, scope.UserID, key)
	require.NoError(t, err)
	_, _, err = registry.Put(t.Context(), objectstore.PutInput{
		Key:         key,
		Body:        strings.NewReader("<tmx/>"),
		Size:        6,
		ContentType: "application/xml",
	})
	require.NoError(t, err)

	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), `{"attemptId":"`+attemptID+`","mode":"preview"}`)
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"status":"queued"`)
	require.Len(t, publisher.messages, 1)

	var mode, status string
	err = scope.Pool.QueryRow(t.Context(), `select mode, status from memory_import_attempts where id=$1`, attemptID).Scan(&mode, &status)
	require.NoError(t, err)
	require.Equal(t, "preview", mode)
	require.Equal(t, "queued", status)
}

func TestFinalizeMemoryImportApplyFromPreviewCompleted(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	publisher := &recordingMemoryInterchangePublisher{}
	api.interchange = publisher
	api.objects = memoryObjectRegistry(t)
	id := scope.MustMemory(t, "", "Product TM")
	attemptID := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
		insert into memory_import_attempts (
			id, organization_id, memory_id, created_by_user_id, operation, status, mode, format,
			source_object_location, source_object_key, source_byte_size, completed_at
		) values ($1,$2,$3,$4,'import','preview_completed','preview','tmx','r2-primary','memory-interchange/preview-done.tmx',6,now())`,
		attemptID, scope.OrganizationID, id, scope.UserID)
	require.NoError(t, err)

	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), `{"attemptId":"`+attemptID+`","mode":"apply"}`)
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
	require.Len(t, publisher.messages, 1)

	var mode, status string
	var completedAt *time.Time
	err = scope.Pool.QueryRow(t.Context(), `select mode, status, completed_at from memory_import_attempts where id=$1`, attemptID).Scan(&mode, &status, &completedAt)
	require.NoError(t, err)
	require.Equal(t, "apply", mode)
	require.Equal(t, "queued", status)
	require.Nil(t, completedAt)
}

func TestFinalizeMemoryImportCancelsUploadPending(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	publisher := &recordingMemoryInterchangePublisher{}
	api.interchange = publisher
	api.objects = memoryObjectRegistry(t)
	id := scope.MustMemory(t, "", "Product TM")
	attemptID := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
		insert into memory_import_attempts (
			id, organization_id, memory_id, created_by_user_id, operation, status, mode, format,
			source_object_location, source_object_key
		) values ($1,$2,$3,$4,'import','upload_pending','apply','tmx','r2-primary','memory-interchange/abandoned.tmx')`,
		attemptID, scope.OrganizationID, id, scope.UserID)
	require.NoError(t, err)

	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), `{"attemptId":"`+attemptID+`","mode":"cancel"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"status":"failed"`)
	require.Empty(t, publisher.messages)

	var status, failureCode string
	err = scope.Pool.QueryRow(t.Context(), `select status, failure_code from memory_import_attempts where id=$1`, attemptID).Scan(&status, &failureCode)
	require.NoError(t, err)
	require.Equal(t, "failed", status)
	require.Equal(t, "memory_import_cancelled", failureCode)
}

func TestFinalizeMemoryImportCancelRejectsActiveAttempt(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	api.interchange = &recordingMemoryInterchangePublisher{}
	api.objects = memoryObjectRegistry(t)
	id := scope.MustMemory(t, "", "Product TM")
	attemptID := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
		insert into memory_import_attempts (
			id, organization_id, memory_id, created_by_user_id, operation, status, mode, format,
			source_object_location, source_object_key
		) values ($1,$2,$3,$4,'import','completed','apply','tmx','r2-primary','memory-interchange/done.tmx')`,
		attemptID, scope.OrganizationID, id, scope.UserID)
	require.NoError(t, err)

	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), `{"attemptId":"`+attemptID+`","mode":"cancel"}`)
	require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "memory_import_not_cancellable")
}

func TestMemoryInterchangeDownloadGuards(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	api.objects = memoryObjectRegistry(t)
	id := scope.MustMemory(t, "", "Product TM")

	importID := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
		insert into memory_import_attempts (
			id, organization_id, memory_id, created_by_user_id, operation, status, mode, format
		) values ($1,$2,$3,$4,'import','completed','apply','tmx')`,
		importID, scope.OrganizationID, id, scope.UserID)
	require.NoError(t, err)
	importRec := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories/"+id+"/import-attempts/"+importID+"/download"), "")
	require.Equal(t, http.StatusBadRequest, importRec.Code, importRec.Body.String())
	require.Contains(t, importRec.Body.String(), "memory_download_unsupported")

	queuedID := uuid.NewString()
	_, err = scope.Pool.Exec(t.Context(), `
		insert into memory_import_attempts (
			id, organization_id, memory_id, created_by_user_id, operation, status, mode, format
		) values ($1,$2,$3,$4,'export','queued','export','tmx')`,
		queuedID, scope.OrganizationID, id, scope.UserID)
	require.NoError(t, err)
	queued := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories/"+id+"/import-attempts/"+queuedID+"/download"), "")
	require.Equal(t, http.StatusConflict, queued.Code, queued.Body.String())
	require.Contains(t, queued.Body.String(), "memory_interchange_not_ready")

	readyID := uuid.NewString()
	_, err = scope.Pool.Exec(t.Context(), `
		insert into memory_import_attempts (
			id, organization_id, memory_id, created_by_user_id, operation, status, mode, format,
			result_object_location, result_object_key, result_filename
		) values ($1,$2,$3,$4,'export','completed','export','tmx','r2-primary','exports/ready.tmx','product.tmx')`,
		readyID, scope.OrganizationID, id, scope.UserID)
	require.NoError(t, err)
	ready := memoryRequest(api, scope, "GET", scope.OrgPath("/translation-memories/"+id+"/import-attempts/"+readyID+"/download"), "")
	require.Equal(t, http.StatusOK, ready.Code, ready.Body.String())
	require.Contains(t, ready.Body.String(), "https://objects.test/download/exports/ready.tmx")
	require.Contains(t, ready.Body.String(), `"filename":"product.tmx"`)
}

func TestMemoryExportWithProjectNamesDownloadsForCreatorOnly(t *testing.T) {
	for _, test := range []struct {
		name, role, options string
		own                 bool
		status              int
	}{
		{"another member", "member", `{"visibleProjects":"all"}`, false, http.StatusForbidden},
		{"another member, empty list", "member", `{"visibleProjects":[]}`, false, http.StatusForbidden},
		{"creator", "member", `{"visibleProjects":["project-1"]}`, true, http.StatusOK},
		{"admin", "admin", `{"visibleProjects":["project-1"]}`, false, http.StatusOK},
		{"no project names", "member", `{"metadata":"keys"}`, false, http.StatusOK},
	} {
		t.Run(test.name, func(t *testing.T) {
			api, scope := memoryTestAPI(t, test.role)
			api.objects = memoryObjectRegistry(t)
			id := scope.MustMemory(t, "", "Product TM")
			var createdBy *string
			if test.own {
				createdBy = &scope.UserID
			}
			attemptID := uuid.NewString()
			_, err := scope.Pool.Exec(t.Context(), `
				insert into memory_import_attempts (
					id, organization_id, memory_id, created_by_user_id, operation, status, mode, format, options,
					result_object_location, result_object_key, result_filename
				) values ($1,$2,$3,$4,'export','completed','export','csv',$5::jsonb,'r2-primary','exports/ready.csv','product.csv')`,
				attemptID, scope.OrganizationID, id, createdBy, test.options)
			require.NoError(t, err)
			path := scope.OrgPath("/translation-memories/" + id + "/import-attempts/" + attemptID)
			rec := memoryRequest(api, scope, "GET", path+"/download", "")
			require.Equal(t, test.status, rec.Code, rec.Body.String())

			detail := memoryRequest(api, scope, "GET", path, "")
			require.Equal(t, http.StatusOK, detail.Code, detail.Body.String())
			require.NotContains(t, detail.Body.String(), "visibleProjects")
		})
	}
}

func TestCreateMemoryImportUploadSignsObject(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	api.objects = memoryObjectRegistry(t)
	id := scope.MustMemory(t, "", "Product TM")
	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import/uploads"), `{"format":"tmx","sourceFilename":"folder/memory.tmx","byteSize":6}`)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"status":"upload_pending"`)
	require.Contains(t, rec.Body.String(), "https://objects.test/upload/")
	require.Contains(t, rec.Body.String(), `"attemptId"`)
}

func memoryImportAttemptOptions(t *testing.T, pool interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}, attemptID string,
) map[string]any {
	t.Helper()
	var raw []byte
	require.NoError(t, pool.QueryRow(t.Context(), `select options from memory_import_attempts where id=$1`, attemptID).Scan(&raw))
	var options map[string]any
	require.NoError(t, json.Unmarshal(raw, &options))
	return options
}

func TestFinalizeMemoryImportStoresImportOptions(t *testing.T) {
	api, scope := memoryTestAPI(t, "admin")
	publisher := &recordingMemoryInterchangePublisher{}
	api.interchange = publisher
	registry := memoryObjectRegistry(t)
	api.objects = registry
	id := scope.MustMemory(t, "", "Product TM")
	queueUpload := func(t *testing.T, body string) (string, int) {
		t.Helper()
		attemptID := uuid.NewString()
		key := "memory-interchange/" + attemptID + ".tmx"
		_, err := scope.Pool.Exec(t.Context(), `
			insert into memory_import_attempts (
				id, organization_id, memory_id, created_by_user_id, operation, status, mode, format, source_object_location, source_object_key
			) values ($1,$2,$3,$4,'import','upload_pending','apply','tmx','r2-primary',$5)`,
			attemptID, scope.OrganizationID, id, scope.UserID, key)
		require.NoError(t, err)
		_, _, err = registry.Put(t.Context(), objectstore.PutInput{Key: key, Body: strings.NewReader("<tmx/>"), Size: 6, ContentType: "application/xml"})
		require.NoError(t, err)
		rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), `{"attemptId":"`+attemptID+`",`+body+`}`)
		return attemptID, rec.Code
	}

	defaults, code := queueUpload(t, `"mode":"preview"`)
	require.Equal(t, http.StatusAccepted, code)
	options := memoryImportAttemptOptions(t, scope.Pool, defaults)
	require.Equal(t, "pending", options["reviewStatus"])
	require.Equal(t, "add", options["conflictMode"])

	chosen, code := queueUpload(t, `"mode":"preview","reviewStatus":"approved","conflictMode":"overwrite"`)
	require.Equal(t, http.StatusAccepted, code)
	options = memoryImportAttemptOptions(t, scope.Pool, chosen)
	require.Equal(t, "approved", options["reviewStatus"])
	require.Equal(t, "overwrite", options["conflictMode"])

	// Applying the preview keeps the options it ran with.
	_, err := scope.Pool.Exec(t.Context(), `update memory_import_attempts set status='preview_completed', completed_at=now() where id=$1`, chosen)
	require.NoError(t, err)
	rec := memoryRequest(api, scope, "POST", scope.OrgPath("/translation-memories/"+id+"/entries/import"), `{"attemptId":"`+chosen+`","mode":"apply"}`)
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
	options = memoryImportAttemptOptions(t, scope.Pool, chosen)
	require.Equal(t, "apply", options["mode"])
	require.Equal(t, "approved", options["reviewStatus"])
	require.Equal(t, "overwrite", options["conflictMode"])

	_, code = queueUpload(t, `"mode":"apply","reviewStatus":"rejected"`)
	require.Equal(t, http.StatusBadRequest, code)
	_, code = queueUpload(t, `"mode":"apply","conflictMode":"merge"`)
	require.Equal(t, http.StatusBadRequest, code)
}
