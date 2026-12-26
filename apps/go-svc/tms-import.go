package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/background"
	"github.com/hyperlocalise/hyperlocalise/internal/interchangeruns"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/tmscatalog"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsconnect"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsimport"
	"github.com/jackc/pgx/v5"
)

// Importing a TMS glossary or memory copies it into a native one. The caller
// creates the native glossary or memory first, the same as for a file import;
// then an operation (internal/tmsimport) exports from the TMS, stores the file
// where an upload would land, and queues the usual interchange run. Without an
// operations queue go-svc does it itself, and a restart ends the import.

const (
	tmsImportTimeout = 10 * time.Minute
	// tmsImportCleanupTimeout fits in backgroundInterruptReserve, so an interrupted import can
	// still be marked as failed.
	tmsImportCleanupTimeout = time.Second
	tmsImportPanicMessage   = "Something went wrong while importing. Try again."
)

type (
	tmsImports    = tmsconnect.Client
	tmsConnection = tmsconnect.Connection
	tmsFailure    = tmsconnect.Failure
)

type tmsResourceResponse struct {
	ExternalID    string   `json:"externalId"`
	Name          string   `json:"name"`
	SourceLocale  *string  `json:"sourceLocale"`
	TargetLocales []string `json:"targetLocales"`
	TermCount     *int     `json:"termCount,omitempty"`
	SegmentCount  *int     `json:"segmentCount,omitempty"`
}

type tmsImportRequest struct {
	CredentialID string `json:"credentialId"`
	ExternalID   string `json:"externalId"`
}

// requireTMSConnection checks the request names the workspace's active TMS.
func requireTMSConnection(ctx context.Context, db dictionaryDB, organizationID string, payload tmsImportRequest) (tmsConnection, error) {
	if strings.TrimSpace(payload.CredentialID) == "" || strings.TrimSpace(payload.ExternalID) == "" {
		return tmsConnection{}, &tmsFailure{Status: http.StatusBadRequest, Code: "invalid_request", Message: "credentialId and externalId are required"}
	}
	conn, err := tmsconnect.Active(ctx, db, organizationID)
	if err != nil {
		return tmsConnection{}, err
	}
	if conn == nil || conn.CredentialID != payload.CredentialID {
		return tmsConnection{}, &tmsFailure{Status: http.StatusConflict, Code: "tms_not_connected", Message: "That TMS is no longer connected to this workspace"}
	}
	return *conn, nil
}

func asGlossaryFailure(err error) error {
	if failure, ok := errors.AsType[*tmsFailure](err); ok {
		return glossaryFailure(failure.Status, failure.Code, failure.Message)
	}
	return err
}

func asMemoryFailure(err error) error {
	if failure, ok := errors.AsType[*tmsFailure](err); ok {
		return memoryFailure(failure.Status, failure.Code, failure.Message)
	}
	return err
}

func tmsResources(resources []tmscatalog.Resource, countAsTerms bool) []tmsResourceResponse {
	out := make([]tmsResourceResponse, 0, len(resources))
	for _, resource := range resources {
		item := tmsResourceResponse{
			ExternalID:    resource.ExternalID,
			Name:          resource.Name,
			SourceLocale:  resource.SourceLocale,
			TargetLocales: resource.TargetLocales,
		}
		if countAsTerms {
			item.TermCount = resource.Count
		} else {
			item.SegmentCount = resource.Count
		}
		out = append(out, item)
	}
	return out
}

// tmsImportFailure is the code and message a run fails with: the given ones, unless the import
// was cut off by a shutdown, which says nothing about the TMS.
func tmsImportFailure(ctx context.Context, code, message string) (string, string) {
	if errors.Is(context.Cause(ctx), background.ErrInterrupted) {
		return "tms_import_interrupted", "The import was interrupted. Start it again."
	}
	return code, message
}

// tmsImportCleanupContext lets a run be marked as failed after its own context ended.
func tmsImportCleanupContext(ctx context.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.WithoutCancel(ctx), tmsImportCleanupTimeout)
}

// tmsImport is one import, as either service that does it needs it.
type tmsImport struct {
	pool     dictionaryPool
	objects  *objectstore.Registry
	provider tmscatalog.Provider
	request  tmsimport.Request
	// publish sends the run to its worker.
	publish func(ctx context.Context, runID string) error
}

// start saves the run with insert and does the import after the request answered.
func (i tmsImport) start(ctx context.Context, queue operations.Publisher, organizationID, userID, insert string, args ...any) error {
	if queue == nil {
		if _, err := i.pool.Exec(ctx, insert, args...); err != nil {
			return err
		}
		i.startHere(ctx)
		return nil
	}
	var operation operations.Operation
	err := pgx.BeginFunc(ctx, i.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, insert, args...); err != nil {
			return err
		}
		var err error
		operation, err = tmsimport.Start(ctx, tx, organizationID, userID, i.request)
		return err
	})
	if err != nil {
		return err
	}
	operations.Send(ctx, queue, operation)
	return nil
}

func (i tmsImport) startHere(ctx context.Context) {
	backgroundWork.Go(ctx, background.Task{
		Name: "tms_import", Timeout: tmsImportTimeout, LogAttrs: []any{"kind", string(i.request.Kind), "run_id", i.request.RunID},
		OnPanic: func(ctx context.Context) { i.fail(ctx, "tms_import_failed", tmsImportPanicMessage) },
	}, i.run)
}

func (i tmsImport) run(ctx context.Context) {
	size, err := tmsimport.Store(ctx, i.objects, i.provider, i.request)
	if failure, ok := errors.AsType[*tmsFailure](err); ok {
		i.fail(ctx, failure.Code, failure.Message)
		return
	}
	if err != nil {
		slog.ErrorContext(ctx, "tms_import_store_failed", "run_id", i.request.RunID, "error", err)
		i.fail(ctx, "tms_export_store_failed", "Could not store the exported file")
		return
	}
	queued, err := tmsimport.Queue(ctx, i.pool, i.request, size)
	if err != nil {
		slog.ErrorContext(ctx, "tms_import_queue_failed", "run_id", i.request.RunID, "error", err)
		i.fail(ctx, "tms_import_queue_failed", "Could not queue the import")
		return
	}
	if !queued {
		return
	}
	if err := i.publish(ctx, i.request.RunID); err != nil {
		slog.ErrorContext(ctx, "tms_import_publish_failed", "run_id", i.request.RunID, "error", err)
	}
}

// fail marks a run that was not queued yet as failed.
func (i tmsImport) fail(ctx context.Context, code, message string) {
	code, message = tmsImportFailure(ctx, code, message)
	cleanupCtx, cancel := tmsImportCleanupContext(ctx)
	defer cancel()
	if err := tmsimport.Fail(cleanupCtx, i.pool, i.request, code, message); err != nil {
		slog.ErrorContext(ctx, "tms_import_fail_failed", "run_id", i.request.RunID, "error", err)
	}
}

// listTMSGlossariesHandler serves GET /v1/orgs/{slug}/tms/glossaries.
func (api *glossaryAPI) listTMSGlossariesHandler(r *http.Request, actor glossaryActor) (any, int, error) {
	conn, err := tmsconnect.Active(r.Context(), api.pool, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	if conn == nil {
		return map[string]any{"connection": nil, "glossaries": []tmsResourceResponse{}}, http.StatusOK, nil
	}
	provider, err := api.tms.Provider(r.Context(), api.pool, *conn, actor.organizationID, actor.userID)
	if err != nil {
		return nil, 0, asGlossaryFailure(err)
	}
	resources, err := provider.ListGlossaries(r.Context())
	if err != nil {
		return nil, 0, asGlossaryFailure(tmsconnect.ProviderFailure(*conn, err))
	}
	return map[string]any{"connection": conn, "glossaries": tmsResources(resources, true)}, http.StatusOK, nil
}

// importGlossaryFromTMSHandler serves POST …/glossaries/{id}/concepts/import/from-tms.
func (api *glossaryAPI) importGlossaryFromTMSHandler(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	if err := api.requireConceptWrite(r.Context(), actor, g); err != nil {
		return nil, 0, err
	}
	if api.objects == nil {
		return nil, 0, glossaryFailure(503, "object_storage_unavailable", "Glossary object storage is unavailable")
	}
	if api.interchange == nil {
		return nil, 0, glossaryFailure(503, "glossary_interchange_unavailable", "Glossary interchange processing is unavailable")
	}
	var payload struct {
		tmsImportRequest
		// Mode is merge unless given. A preview is committed like the preview of a file.
		Mode           *string `json:"mode"`
		PreviewForMode *string `json:"previewForMode"`
		Deduplicate    *bool   `json:"deduplicate"`
	}
	if err := readGlossaryBody(r, []string{"credentialId", "externalId", "mode", "previewForMode", "deduplicate"}, &payload); err != nil {
		return nil, 0, err
	}
	mode, err := glossaryImportMode(payload.Mode)
	if err != nil {
		return nil, 0, err
	}
	proposal, err := contributorProposal(actor, g)
	if err != nil {
		return nil, 0, err
	}
	options, err := json.Marshal(map[string]any{
		"mode": mode, "previewForMode": payload.PreviewForMode, "strictLocale": nil, "localeMapping": nil,
		"deduplicate": glossaryImportDeduplicateEnabled(payload.Deduplicate), "contributor": proposal != nil,
	})
	if err != nil {
		return nil, 0, err
	}
	conn, err := requireTMSConnection(r.Context(), api.pool, actor.organizationID, payload.tmsImportRequest)
	if err != nil {
		return nil, 0, asGlossaryFailure(err)
	}
	// Mint now, so a disconnected or unsupported TMS fails the request rather than the run.
	provider, err := api.tms.Provider(r.Context(), api.pool, conn, actor.organizationID, actor.userID)
	if err != nil {
		return nil, 0, asGlossaryFailure(err)
	}
	runID := uuid.NewString()
	location := api.objects.DefaultLocationID()
	key := fmt.Sprintf("glossary-interchange/%s/%s/import/%s.tbx", actor.organizationID, g.ID, runID)
	filename := fmt.Sprintf("%s-glossary-%s.tbx", conn.ProviderKind, payload.ExternalID)
	err = tmsImport{
		pool: api.pool, objects: api.objects, provider: provider, publish: api.publishImport,
		request: tmsimport.Request{Kind: interchangeruns.Glossary, RunID: runID, Connection: conn, ExternalID: payload.ExternalID, ObjectKey: key},
	}.start(r.Context(), api.operations, actor.organizationID, actor.userID,
		`insert into glossary_import_runs (id, organization_id, glossary_id, created_by_user_id, operation, format, mode, status, source_filename, source_object_location, source_object_key, options) values ($1,$2,$3,$4,'import','tbx',$8,'upload_pending',$5,$6,$7,$9::jsonb)`,
		runID, actor.organizationID, g.ID, actor.userID, filename, location, key, mode, options)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"reportId": runID, "operation": "import", "status": "upload_pending"}, http.StatusAccepted, nil
}

// listTMSMemoriesHandler serves GET /v1/orgs/{slug}/tms/translation-memories.
func (api *memoryAPI) listTMSMemoriesHandler(r *http.Request, actor memoryActor) (any, int, error) {
	conn, err := tmsconnect.Active(r.Context(), api.pool, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	if conn == nil {
		return map[string]any{"connection": nil, "memories": []tmsResourceResponse{}}, http.StatusOK, nil
	}
	provider, err := api.tms.Provider(r.Context(), api.pool, *conn, actor.organizationID, actor.userID)
	if err != nil {
		return nil, 0, asMemoryFailure(err)
	}
	resources, err := provider.ListMemories(r.Context())
	if err != nil {
		return nil, 0, asMemoryFailure(tmsconnect.ProviderFailure(*conn, err))
	}
	return map[string]any{"connection": conn, "memories": tmsResources(resources, false)}, http.StatusOK, nil
}

// importMemoryFromTMSHandler serves POST …/translation-memories/{id}/entries/import/from-tms.
func (api *memoryAPI) importMemoryFromTMSHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	if denied, err := api.denyMemoryAction(r.Context(), actor, m, "import", true, true); denied {
		return nil, 0, err
	}
	if api.objects == nil {
		return nil, 0, memoryFailure(503, "object_storage_unavailable", "Memory object storage is unavailable")
	}
	if api.interchange == nil {
		return nil, 0, memoryFailure(503, "memory_interchange_unavailable", "Memory interchange processing is unavailable")
	}
	var payload tmsImportRequest
	if err := readMemoryBody(r, []string{"credentialId", "externalId"}, &payload); err != nil {
		return nil, 0, err
	}
	conn, err := requireTMSConnection(r.Context(), api.pool, actor.organizationID, payload)
	if err != nil {
		return nil, 0, asMemoryFailure(err)
	}
	provider, err := api.tms.Provider(r.Context(), api.pool, conn, actor.organizationID, actor.userID)
	if err != nil {
		return nil, 0, asMemoryFailure(err)
	}
	attemptID := uuid.NewString()
	location := api.objects.DefaultLocationID()
	key := fmt.Sprintf("memory-interchange/%s/%s/import/%s.tmx", actor.organizationID, m.ID, attemptID)
	filename := fmt.Sprintf("%s-memory-%s.tmx", conn.ProviderKind, payload.ExternalID)
	err = tmsImport{
		pool: api.pool, objects: api.objects, provider: provider, publish: api.publishImport,
		request: tmsimport.Request{Kind: interchangeruns.Memory, RunID: attemptID, Connection: conn, ExternalID: payload.ExternalID, ObjectKey: key},
	}.start(r.Context(), api.operations, actor.organizationID, actor.userID,
		`insert into memory_import_attempts (id, organization_id, memory_id, created_by_user_id, operation, status, mode, format, source_filename, source_object_location, source_object_key) values ($1,$2,$3,$4,'import','upload_pending','apply','tmx',$5,$6,$7)`,
		attemptID, actor.organizationID, m.ID, actor.userID, filename, location, key)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"attemptId": attemptID, "operation": "import", "status": "upload_pending"}, http.StatusAccepted, nil
}
