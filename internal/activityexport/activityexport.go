// Package activityexport writes a workspace's activity log to a CSV file. It is an operation: go-svc
// starts it, apps/operations-lambda writes the file, and the person downloads it when it is ready.
package activityexport

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/activitylog"
	"github.com/hyperlocalise/hyperlocalise/internal/csvsafe"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// Type is the operation's type.
	Type = "activity_log_export"

	// KeepFor is how long a file can be downloaded. Then RemoveExpired deletes it: it names people.
	KeepFor = 7 * 24 * time.Hour

	// maxFileBytes keeps the file within the disk of the function that writes it.
	maxFileBytes = 400 * 1024 * 1024

	keyPrefix    = "activity-log-exports/"
	contentType  = "text/csv; charset=utf-8"
	removeBatch  = 100
	dayFormat    = "2006-01-02"
	timeFormat   = "2006-01-02T15:04:05.000Z"
	exportedType = "activity_log_exported"
)

// Pool is a pool, or one that traces its queries.
type Pool interface {
	operations.DB
	Begin(ctx context.Context) (pgx.Tx, error)
}

// ErrRunning means that the workspace has an export that has not ended.
var ErrRunning = errors.New("activity log export already running")

// Range is what to export: from From until just before To. Each keeps the offset it came with, so
// that the file is named after the person's own days.
type Range struct {
	From time.Time `json:"from"`
	To   time.Time `json:"to"`
}

func (r Range) filename() string {
	return "activity-log-" + r.From.Format(dayFormat) + "-to-" + r.To.Add(-time.Nanosecond).Format(dayFormat) + ".csv"
}

// Result is the file. Location and Key are for us, and go when the file is deleted.
type Result struct {
	Filename string `json:"filename"`
	Rows     int    `json:"rows"`
	Bytes    int64  `json:"bytes"`
	Location string `json:"location,omitempty"`
	Key      string `json:"key,omitempty"`
}

// Export is one export, as its list shows it.
type Export struct {
	operations.Operation
	Range Range
	// File is nil until it is written.
	File *Result
	// CreatedByName is empty when the person's account is gone.
	CreatedByName string
}

// Request is a new export.
type Request struct {
	OrganizationID string
	UserID         string
	Range          Range
}

// Start saves an export and that it was asked for, and asks a worker to write it. A workspace writes
// one at a time, because the worker also does the operations of others.
func Start(ctx context.Context, pool Pool, queue operations.Publisher, request Request) (operations.Operation, error) {
	var operation operations.Operation
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		// Two requests at once would both see that none is running.
		if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtextextended($1, 0))`, Type+":"+request.OrganizationID); err != nil {
			return fmt.Errorf("lock activity log exports: %w", err)
		}
		var running bool
		if err := tx.QueryRow(ctx, `select exists (
				select 1 from operations
				where organization_id = $1 and idempotency_key is not null and type = $2 and status in ('queued', 'running')
			)`, request.OrganizationID, Type).Scan(&running); err != nil {
			return fmt.Errorf("find a running activity log export: %w", err)
		}
		if running {
			return ErrRunning
		}
		var err error
		operation, _, err = operations.Save(ctx, tx, operations.StartInput{
			OrganizationID: request.OrganizationID, Type: Type, Params: request.Range, CreatedByUserID: request.UserID,
			// The index of these keys is the one that finds a workspace's exports.
			IdempotencyKey: Type + ":" + uuid.NewString(), RequestHash: Type,
		})
		if err != nil {
			return err
		}
		return insertActivity(ctx, tx, request, operation.ID)
	})
	if err != nil {
		return operations.Operation{}, err
	}
	operations.Send(ctx, queue, operation)
	return operation, nil
}

func insertActivity(ctx context.Context, tx pgx.Tx, request Request, operationID string) error {
	payload, err := json.Marshal(map[string]any{
		"exportId": operationID, "from": request.Range.From.Format(time.RFC3339), "to": request.Range.To.Format(time.RFC3339),
	})
	if err != nil {
		return err
	}
	event := activitylog.Event{
		ActorKind: "user", ActorUserID: &request.UserID, CreatedAt: time.Now().UTC().Format(time.RFC3339Nano),
		EventType: exportedType, ID: uuid.NewString(), OrganizationID: request.OrganizationID,
		Payload: payload, TargetID: request.OrganizationID, TargetKind: "organization",
	}
	message := activitylog.Message{Event: event, MessageType: activitylog.MessageType, SchemaVersion: activitylog.SchemaVersion}
	if err := activitylog.ValidateMessage(message); err != nil {
		return err
	}
	if err := activitylog.NewStore(tx).Insert(ctx, event); err != nil {
		return fmt.Errorf("save that the activity log was exported: %w", err)
	}
	return nil
}

const selectExports = `
	select o.id::text, o.type, o.status, o.result, o.error_code, coalesce(o.error_message, ''), coalesce(o.error_retryable, false),
		o.cancel_requested_at is not null, o.created_at, o.started_at, o.completed_at, o.params,
		coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(u.first_name), ''), nullif(btrim(u.last_name), ''))), ''), u.email, '')
	from operations o left join users u on u.id = o.created_by_user_id
	where o.organization_id = $1 and o.idempotency_key is not null and o.type = $2
		and coalesce(o.completed_at, o.created_at) > now() - make_interval(secs => $3)`

// List returns the workspace's exports of the last week, the newest first.
func List(ctx context.Context, db operations.DB, organizationID string) ([]Export, error) {
	rows, err := db.Query(ctx, selectExports+` order by o.created_at desc, o.id limit 20`, organizationID, Type, KeepFor.Seconds())
	if err != nil {
		return nil, fmt.Errorf("list activity log exports: %w", err)
	}
	exports, err := pgx.CollectRows(rows, scan)
	if err != nil {
		return nil, fmt.Errorf("list activity log exports: %w", err)
	}
	return exports, nil
}

// Get returns one export, or operations.ErrNotFound.
func Get(ctx context.Context, db operations.DB, organizationID, id string) (Export, error) {
	if uuid.Validate(id) != nil {
		return Export{}, operations.ErrNotFound
	}
	rows, err := db.Query(ctx, selectExports+` and o.id = $4`, organizationID, Type, KeepFor.Seconds(), id)
	if err != nil {
		return Export{}, fmt.Errorf("read activity log export: %w", err)
	}
	export, err := pgx.CollectExactlyOneRow(rows, scan)
	if errors.Is(err, pgx.ErrNoRows) {
		return Export{}, operations.ErrNotFound
	}
	if err != nil {
		return Export{}, fmt.Errorf("read activity log export: %w", err)
	}
	return export, nil
}

func scan(row pgx.CollectableRow) (Export, error) {
	var export Export
	var result, params []byte
	var code *string
	var failure operations.Failure
	if err := row.Scan(&export.ID, &export.Type, &export.Status, &result, &code, &failure.Message, &failure.Retryable,
		&export.CancelRequested, &export.CreatedAt, &export.StartedAt, &export.CompletedAt, &params, &export.CreatedByName); err != nil {
		return Export{}, err
	}
	if code != nil {
		failure.Code = *code
		export.Failure = &failure
	}
	if err := json.Unmarshal(params, &export.Range); err != nil {
		return Export{}, err
	}
	// An export that is running or has failed can have a result too, for RemoveExpired.
	if result != nil && export.Status == operations.StatusSucceeded {
		if err := json.Unmarshal(result, &export.File); err != nil {
			return Export{}, err
		}
	}
	return export, nil
}

// Handler writes the file. connect opens a connection for the one query, which can take minutes.
// Through PgBouncer it would hold one that all services share.
func Handler(pool Pool, connect func(context.Context) (*pgxpool.Pool, error), objects *objectstore.Registry) operations.Handler {
	return func(ctx context.Context, run *operations.Run) error {
		var exported Range
		if err := json.Unmarshal(run.Params, &exported); err != nil {
			return fmt.Errorf("read activity log export: %w", err)
		}
		if objects == nil {
			return errors.New("object storage is not configured")
		}
		file, err := os.CreateTemp("", "activity-log-*.csv")
		if err != nil {
			return fmt.Errorf("create activity log file: %w", err)
		}
		defer func() {
			_ = file.Close()
			_ = os.Remove(file.Name())
		}()

		direct, err := connect(ctx)
		if err != nil {
			return fmt.Errorf("connect directly: %w", err)
		}
		rows, err := Write(ctx, direct, run.OrganizationID, exported, &limitedWriter{to: file, left: maxFileBytes})
		direct.Close()
		if err != nil {
			return err
		}
		size, err := file.Seek(0, io.SeekCurrent)
		if err != nil {
			return fmt.Errorf("measure activity log file: %w", err)
		}
		if _, err := file.Seek(0, io.SeekStart); err != nil {
			return fmt.Errorf("read activity log file: %w", err)
		}
		// The same key in every try, so that a later one replaces the file of an earlier one. It is saved
		// before the file is stored, so that RemoveExpired also finds the file of an export that then fails.
		result := Result{Filename: exported.filename(), Rows: rows, Bytes: size}
		result.Key = keyPrefix + run.OrganizationID + "/" + run.ID + "/" + result.Filename
		result.Location = objects.DefaultLocationID()
		if err := reserve(ctx, pool, run.ID, result); err != nil {
			return err
		}
		ref, _, err := objects.Put(ctx, objectstore.PutInput{Key: result.Key, Body: file, Size: size, ContentType: contentType})
		if err != nil {
			return fmt.Errorf("store activity log file: %w", err)
		}
		result.Location = ref.LocationID
		servicelog.NoteContext(ctx, "rows", rows, "file_bytes", size)
		return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error { return run.Succeed(ctx, tx, result) })
	}
}

// reserve saves where the file will be. An export that has ended, such as one that another try
// finished, keeps what it has.
func reserve(ctx context.Context, db operations.DB, id string, result Result) error {
	body, err := json.Marshal(result)
	if err != nil {
		return fmt.Errorf("marshal activity log file: %w", err)
	}
	tag, err := db.Exec(ctx, `update operations set result = $2 where id = $1 and status = 'running'`, id, body)
	if err != nil {
		return fmt.Errorf("save where the activity log file will be: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return errors.New("activity log export is not running")
	}
	return nil
}

// limitedWriter refuses a file that is too big, in words for the person.
type limitedWriter struct {
	to   io.Writer
	left int64
}

func (w *limitedWriter) Write(p []byte) (int, error) {
	if w.left -= int64(len(p)); w.left < 0 {
		return 0, &operations.Failure{
			Code: "activity_log_export_too_large", Message: "There is too much activity in these dates for one file. Choose fewer days.",
		}
	}
	return w.to.Write(p)
}

var header = []string{
	"time", "actor_type", "actor", "actor_email", "api_key_id", "api_key_name", "api_key_prefix", "event", "target_type", "target_id", "target", "details",
}

// rowsSQL reads the events with the names that the activity log page shows. Names are the ones of
// today, and what an event itself holds when its target is gone.
const rowsSQL = `
	select e.created_at, e.actor_kind,
		case e.actor_kind when 'system' then 'System' when 'agent' then 'Agent' else
			coalesce(nullif(btrim(concat_ws(' ', nullif(btrim(u.first_name), ''), nullif(btrim(u.last_name), ''))), ''), u.email,
				case when e.actor_kind = 'api_key' then coalesce(nullif(k.name, ''), 'API credential') else 'Deleted user' end) end,
		coalesce(u.email, ''), case when e.actor_kind = 'api_key' then coalesce(e.actor_credential_id::text, '') else '' end,
		coalesce(k.name, ''), coalesce(k.key_prefix, ''), e.event_type, e.target_kind, e.target_id,
		coalesce(p.name, g.name, m.name, d.name, ld.domain_key, j.kind::text, wa.name, vw.name, q.identifier,
			nullif(btrim(concat_ws(' ', nullif(btrim(member.first_name), ''), nullif(btrim(member.last_name), ''))), ''), member.email,
			nullif(btrim(e.payload->>'name'), ''), nullif(btrim(e.payload->>'identifier'), ''), nullif(btrim(e.payload->>'fileName'), ''),
			nullif(btrim(e.payload->>'integrationKind'), ''), nullif(btrim(e.payload->>'keyPrefix'), ''), ''),
		coalesce(e.payload::text, '{}')
	from organization_activity_events e
	left join users u on u.id = e.actor_user_id
	left join organization_api_keys k on e.actor_kind = 'api_key' and k.organization_id = $1 and k.id::text = e.actor_credential_id::text
	left join projects p on e.target_kind = 'project' and p.organization_id = $1 and p.id = e.target_id
	left join glossaries g on e.target_kind = 'glossary' and g.organization_id = $1 and g.id::text = e.target_id
	left join memories m on e.target_kind = 'translation_memory' and m.organization_id = $1 and m.id::text = e.target_id
	left join spellcheck_word_libraries d on e.target_kind = 'dictionary' and d.organization_id = $1 and d.id::text = e.target_id
	left join linked_domains ld on e.target_kind = 'linked_domain' and ld.organization_id = $1 and ld.id::text = e.target_id
	left join jobs j on e.target_kind = 'job' and j.organization_id = $1 and j.id = e.target_id
	left join workspace_automations wa on e.target_kind = 'automation' and wa.organization_id = $1 and wa.id::text = e.target_id
	left join visual_workflows vw on e.target_kind = 'visual_workflow' and vw.organization_id = $1 and vw.id::text = e.target_id
	left join issue_sheet_issues q on e.target_kind = 'query' and q.organization_id = $1 and q.id::text = e.target_id
	left join organization_memberships om on e.target_kind = 'membership' and om.organization_id = $1 and om.id::text = e.target_id
	left join users member on member.id = coalesce(om.user_id,
		case when e.target_kind = 'membership' and pg_input_is_valid(e.payload->>'memberUserId', 'uuid') then (e.payload->>'memberUserId')::uuid end)
	where e.organization_id = $1 and e.created_at >= $2 and e.created_at < $3
	order by e.created_at desc, e.id desc`

// Write writes the events of the range as CSV, the newest first, and returns how many there are.
func Write(ctx context.Context, db operations.DB, organizationID string, exported Range, to io.Writer) (int, error) {
	out := csv.NewWriter(to)
	if err := out.Write(header); err != nil {
		return 0, err
	}
	rows, err := db.Query(ctx, rowsSQL, organizationID, exported.From, exported.To)
	if err != nil {
		return 0, fmt.Errorf("read activity log: %w", err)
	}
	defer rows.Close()
	count := 0
	for rows.Next() {
		var at time.Time
		row := make([]string, len(header))
		columns := []any{&at}
		for i := range row[1:] {
			columns = append(columns, &row[i+1])
		}
		if err := rows.Scan(columns...); err != nil {
			return 0, fmt.Errorf("read activity log: %w", err)
		}
		row[0] = at.UTC().Format(timeFormat)
		if err := out.Write(csvsafe.EscapeRow(row)); err != nil {
			return 0, err
		}
		count++
	}
	if err := rows.Err(); err != nil {
		return 0, fmt.Errorf("read activity log: %w", err)
	}
	out.Flush()
	return count, out.Error()
}

// RemoveExpired deletes the files that can no longer be downloaded, and those that exports which
// failed or were cancelled may have left, and returns how many.
func RemoveExpired(ctx context.Context, db operations.DB, objects *objectstore.Registry) (int, error) {
	rows, err := db.Query(ctx, `
		select id::text, result->>'location', result->>'key' from operations
		where completed_at < now() - make_interval(secs => $1) and type = $2 and result ? 'key'
		order by completed_at limit $3`, KeepFor.Seconds(), Type, removeBatch)
	if err != nil {
		return 0, fmt.Errorf("find expired activity log files: %w", err)
	}
	type file struct{ ID, Location, Key string }
	files, err := pgx.CollectRows(rows, pgx.RowToStructByPos[file])
	if err != nil {
		return 0, fmt.Errorf("find expired activity log files: %w", err)
	}
	var failures error
	removed := 0
	for _, f := range files {
		if err := remove(ctx, db, objects, f.ID, f.Location, f.Key); err != nil {
			failures = errors.Join(failures, err)
			continue
		}
		removed++
	}
	return removed, failures
}

func remove(ctx context.Context, db operations.DB, objects *objectstore.Registry, id, location, key string) error {
	store, err := objects.Resolve(location)
	if err != nil {
		return fmt.Errorf("find storage of an activity log file: %w", err)
	}
	if err := store.Delete(ctx, key); err != nil && !errors.Is(err, objectstore.ErrNotFound) {
		return fmt.Errorf("delete activity log file: %w", err)
	}
	if _, err := db.Exec(ctx, `update operations set result = result - 'key' - 'location' where id = $1`, id); err != nil {
		return fmt.Errorf("save that an activity log file is gone: %w", err)
	}
	return nil
}
