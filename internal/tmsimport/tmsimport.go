// Package tmsimport copies a glossary or translation memory of a connected TMS into a native one. It
// downloads the export, stores the file where an upload would land, and queues the usual import run.
//
// The download is an operation, so that it outlives the service that started it. People follow the
// import run, not the operation.
package tmsimport

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/interchangeruns"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/hyperlocalise/hyperlocalise/internal/tmscatalog"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsconnect"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Type is the operation's type.
const Type = "tms_import"

// The largest exports, as for uploads.
const (
	maxGlossaryBytes = 25 * 1024 * 1024
	maxMemoryBytes   = 100 * 1024 * 1024
)

// statusPending is the status of a run whose file is not there yet.
const statusPending = "upload_pending"

// Request is one import. It is saved as the operation's params.
type Request struct {
	Kind interchangeruns.Kind `json:"kind"`
	// RunID is the import run, which waits for its file.
	RunID      string                `json:"runId"`
	Connection tmsconnect.Connection `json:"connection"`
	ExternalID string                `json:"externalId"`
	// ObjectKey is where the file goes, in the default location.
	ObjectKey string `json:"objectKey"`
}

// Start saves the operation in tx, next to its run. Send it when tx is committed.
func Start(ctx context.Context, tx pgx.Tx, organizationID, userID string, request Request) (operations.Operation, error) {
	operation, _, err := operations.Save(ctx, tx, operations.StartInput{
		OrganizationID: organizationID, Type: Type, Params: request, CreatedByUserID: userID,
	})
	return operation, err
}

// Store downloads the export and saves it as the run's file. It returns the file's size, or a
// *tmsconnect.Failure with what to tell the person.
func Store(ctx context.Context, objects *objectstore.Registry, provider tmscatalog.Provider, request Request) (int, error) {
	export, maxBytes, contentType := provider.ExportGlossary, int64(maxGlossaryBytes), "application/x-tbx+xml"
	if request.Kind == interchangeruns.Memory {
		export, maxBytes, contentType = provider.ExportMemory, maxMemoryBytes, "application/x-tmx+xml"
	}
	file, err := export(ctx, request.ExternalID, maxBytes)
	if err != nil {
		return 0, exportFailure(tmsconnect.ProviderFailure(request.Connection, err))
	}
	if len(bytes.TrimSpace(file.Content)) == 0 {
		return 0, exportFailure(&tmsconnect.Failure{Message: fmt.Sprintf("The %s export was empty", request.Connection.DisplayName)})
	}
	// Another try replaces the file of the one before.
	if _, _, err := objects.Put(ctx, objectstore.PutInput{
		Key: request.ObjectKey, Body: bytes.NewReader(file.Content), Size: int64(len(file.Content)), ContentType: contentType,
	}); err != nil {
		return 0, fmt.Errorf("store TMS export: %w", err)
	}
	return len(file.Content), nil
}

func exportFailure(err error) error {
	failure, ok := errors.AsType[*tmsconnect.Failure](err)
	if !ok {
		return err
	}
	return &tmsconnect.Failure{Status: failure.Status, Code: "tms_export_failed", Message: failure.Message}
}

// Queue lets a worker import the stored file. It reports false when the run no longer waits for one,
// because the person cancelled it.
func Queue(ctx context.Context, db interchangeruns.DB, request Request, size int) (bool, error) {
	sql, args := `update glossary_import_runs set `+interchangeruns.SetQueued+` where id=$1 and status='`+statusPending+`'`, []any{request.RunID}
	if request.Kind == interchangeruns.Memory {
		// A TMS memory is a known origin: its entries are the provider's stored translations, so
		// the copy keeps them approved. Existing entries are kept (add mode). Crowdin names its main
		// languages without a region, which no string of a fr-FR project would match.
		options, err := json.Marshal(map[string]any{
			"maxUnits": nil, "mode": "apply",
			"reviewStatus": memoryinterchange.REVIEW_STATUS_APPROVED, "conflictMode": memoryinterchange.IMPORT_CONFLICT_MODE_ADD,
			"regionalLocales": true,
		})
		if err != nil {
			return false, err
		}
		sql = `update memory_import_attempts set ` + interchangeruns.SetQueued + `, options=$2::jsonb, source_byte_size=$3 where id=$1 and status='` + statusPending + `'`
		args = append(args, options, size)
	}
	tag, err := db.Exec(ctx, sql, args...)
	if err != nil {
		return false, fmt.Errorf("queue TMS import: %w", err)
	}
	return tag.RowsAffected() > 0, nil
}

// Fail ends a run that still waits for its file.
func Fail(ctx context.Context, db interchangeruns.DB, request Request, code, message string) error {
	return interchangeruns.Fail(ctx, db, request.Kind, request.RunID, code, message, statusPending)
}

// Importer does the operations.
type Importer struct {
	Pool    *pgxpool.Pool
	Objects *objectstore.Registry
	// TMS is nil when it is not configured. Imports then fail with a message that says so.
	TMS    *tmsconnect.Client
	Queues interchangeruns.Queues
}

// Handlers returns the handler for an operations.Worker.
func (i *Importer) Handlers() map[string]operations.Handler {
	return map[string]operations.Handler{Type: i.handle}
}

func (i *Importer) handle(ctx context.Context, run *operations.Run) error {
	var request Request
	if err := json.Unmarshal(run.Params, &request); err != nil {
		return fmt.Errorf("read TMS import: %w", err)
	}
	servicelog.Identify(ctx, "run_id", request.RunID)
	servicelog.NoteContext(ctx, "kind", string(request.Kind), "provider", request.Connection.ProviderKind)

	size, err := i.store(ctx, run, request)
	if ctx.Err() != nil {
		// Stopped, and perhaps by another try that goes on. SweepRuns ends the run if none does.
		return errors.Join(err, ctx.Err())
	}
	if failure, ok := errors.AsType[*tmsconnect.Failure](err); ok {
		if err := Fail(ctx, i.Pool, request, failure.Code, failure.Message); err != nil {
			return err
		}
		return &operations.Failure{Code: failure.Code, Message: failure.Message, Retryable: true}
	}
	if err != nil {
		return err
	}
	servicelog.NoteContext(ctx, "file_bytes", size)

	err = pgx.BeginFunc(ctx, i.Pool, func(tx pgx.Tx) error {
		queued, err := Queue(ctx, tx, request, size)
		if err != nil {
			return err
		}
		if !queued {
			return &operations.Failure{Code: "import_ended", Message: "The import was cancelled."}
		}
		return run.Succeed(ctx, tx, map[string]string{"runId": request.RunID})
	})
	if err != nil {
		return err
	}
	if err := i.Queues.Send(ctx, request.Kind, interchangeruns.Run{
		ID: request.RunID, OrganizationID: run.OrganizationID, Operation: "import",
	}); err != nil {
		// The sweep sends it again.
		slog.WarnContext(ctx, "tms_import_send_failed", append([]any{"run_id", request.RunID}, servicelog.ErrorAttrs(err)...)...)
	}
	return nil
}

func (i *Importer) store(ctx context.Context, run *operations.Run, request Request) (int, error) {
	provider, err := i.TMS.Provider(ctx, i.Pool, request.Connection, run.OrganizationID, run.CreatedByUserID)
	if err != nil {
		return 0, err
	}
	return Store(ctx, i.Objects, provider, request)
}

// SweepRuns ends the runs that wait for a file whose operation has ended without one: its workers
// died, or none was there.
func SweepRuns(ctx context.Context, db interchangeruns.DB) (int, error) {
	ended := 0
	for _, sql := range []string{
		`update glossary_import_runs r set status='failed', error_code='tms_import_failed', error_message=coalesce(o.error_message, $2), completed_at=now()`,
		`update memory_import_attempts r set status='failed', failure_code='tms_import_failed', failure_message=coalesce(o.error_message, $2), completed_at=now()`,
	} {
		tag, err := db.Exec(ctx, sql+`
			from operations o
			where o.type = $1 and o.status in ('failed', 'cancelled') and o.completed_at > now() - interval '1 day'
				and r.id = (o.params->>'runId')::uuid and r.status = '`+statusPending+`'`,
			Type, "The import was stopped. Start it again.")
		if err != nil {
			return ended, fmt.Errorf("end TMS import runs: %w", err)
		}
		ended += int(tag.RowsAffected())
	}
	return ended, nil
}
