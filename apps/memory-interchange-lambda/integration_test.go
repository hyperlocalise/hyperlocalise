package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"slices"
	"strings"
	"testing"

	"github.com/aws/aws-lambda-go/events"
	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange/fixtures"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

const testObjectLocation = "local"

type memoryFixture struct {
	pool           *pgxpool.Pool
	store          objectstore.Store
	objects        *objectstore.Registry
	userID         string
	organizationID string
	memoryID       string
}

func newMemoryFixture(t testing.TB) memoryFixture {
	t.Helper()
	ctx := t.Context()
	pool := testenv.NewPool(t)
	require.NoError(t, pool.Ping(ctx))

	store := memory.New()
	objects, err := objectstore.NewRegistry(testObjectLocation, map[string]objectstore.Store{testObjectLocation: store})
	require.NoError(t, err)
	suffix := uuid.NewString()
	f := memoryFixture{
		pool:           pool,
		store:          store,
		objects:        objects,
		userID:         uuid.NewString(),
		organizationID: uuid.NewString(),
		memoryID:       uuid.NewString(),
	}
	f.exec(t, `insert into users (id, workos_user_id, email) values ($1, $2, $3)`, f.userID, "user_"+suffix, suffix+"@example.com")
	f.exec(t, `insert into organizations (id, workos_organization_id, name, slug, lifecycle_status) values ($1, $2, $3, $4, 'active')`,
		f.organizationID, "org_"+suffix, "Acme "+suffix, "org-"+strings.ReplaceAll(suffix[:12], "-", ""))
	f.exec(t, `insert into memories (id, organization_id, created_by_user_id, name, description, status, source) values ($1, $2, $3, 'Product TM', '', 'active', 'native')`,
		f.memoryID, f.organizationID, f.userID)
	t.Cleanup(func() {
		cleanup := context.Background()
		_, _ = pool.Exec(cleanup, `delete from organizations where id = $1`, f.organizationID)
		_, _ = pool.Exec(cleanup, `delete from users where id = $1`, f.userID)
	})
	return f
}

func (f memoryFixture) exec(t testing.TB, sql string, args ...any) {
	t.Helper()
	_, err := f.pool.Exec(t.Context(), sql, args...)
	require.NoError(t, err)
}

func (f memoryFixture) putObject(t testing.TB, key string, body []byte) {
	t.Helper()
	_, err := f.store.Put(t.Context(), objectstore.PutInput{Key: key, Body: bytes.NewReader(body), Size: int64(len(body)), ContentType: "text/plain"})
	require.NoError(t, err)
}

func (f memoryFixture) attempt(t testing.TB, operation, mode, format, key, options string) string {
	t.Helper()
	id := uuid.NewString()
	f.exec(t, `insert into memory_import_attempts (id, organization_id, memory_id, created_by_user_id, operation, status, mode, format, options, source_object_location, source_object_key)
		values ($1, $2, $3, $4, $5, 'queued', $6, $7, $8::jsonb, $9, nullif($10, ''))`,
		id, f.organizationID, f.memoryID, f.userID, operation, mode, format, options, testObjectLocation, key)
	return id
}

func (f memoryFixture) importFile(t testing.TB, mode, format string, body []byte, options string) string {
	t.Helper()
	key := "memory-interchange/" + uuid.NewString() + "." + format
	f.putObject(t, key, body)
	return f.attempt(t, "import", mode, format, key, options)
}

func (f memoryFixture) run(t testing.TB, attemptID, operation string) error {
	t.Helper()
	_, err := processMemoryInterchangeRun(t.Context(), f.pool, f.objects, memoryInterchangeMessage{SchemaVersion: 1, AttemptID: attemptID, Operation: operation})
	return err
}

type attemptState struct {
	Status      string
	FailureCode *string
	Counts      map[string]any
	SHA256      *string
	Header      *string
	ResultKey   *string
	ResultName  *string
	ResultType  *string
}

func (f memoryFixture) state(t testing.TB, attemptID string) attemptState {
	t.Helper()
	var state attemptState
	var counts []byte
	require.NoError(t, f.pool.QueryRow(t.Context(), `select status, failure_code, counts, source_sha256, header_srclang, result_object_key, result_filename, result_content_type from memory_import_attempts where id=$1`, attemptID).
		Scan(&state.Status, &state.FailureCode, &counts, &state.SHA256, &state.Header, &state.ResultKey, &state.ResultName, &state.ResultType))
	if len(counts) > 0 {
		require.NoError(t, json.Unmarshal(counts, &state.Counts))
	}
	return state
}

func (f memoryFixture) entryCount(t testing.TB) int {
	t.Helper()
	var count int
	require.NoError(t, f.pool.QueryRow(t.Context(), `select count(*) from memory_entries where memory_id=$1`, f.memoryID).Scan(&count))
	return count
}

func (f memoryFixture) diagnosticCodes(t *testing.T, attemptID string) []string {
	t.Helper()
	rows, err := f.pool.Query(t.Context(), `select code from memory_import_attempt_diagnostics where attempt_id=$1 order by code`, attemptID)
	require.NoError(t, err)
	defer rows.Close()
	var codes []string
	for rows.Next() {
		var code string
		require.NoError(t, rows.Scan(&code))
		codes = append(codes, code)
	}
	require.NoError(t, rows.Err())
	return codes
}

func readFixture(t *testing.T, name string) []byte {
	t.Helper()
	data, err := fixtures.Read(name)
	require.NoError(t, err)
	return data
}

func tmxUnit(tuid, source, target string) string {
	return `<tu tuid="` + tuid + `"><tuv xml:lang="en"><seg>` + source + `</seg></tuv><tuv xml:lang="vi"><seg>` + target + `</seg></tuv></tu>`
}

func tmxDocument(units ...string) []byte {
	return []byte(`<?xml version="1.0" encoding="UTF-8"?><tmx version="1.4"><header srclang="en"/><body>` + strings.Join(units, "") + `</body></tmx>`)
}

func TestMemoryImportApplyCreatesEntriesAndIsIdempotent(t *testing.T) {
	f := newMemoryFixture(t)
	attemptID := f.importFile(t, "apply", "csv", readFixture(t, "crowdin-two-column.csv"), `{}`)

	require.NoError(t, f.run(t, attemptID, "import"))
	state := f.state(t, attemptID)
	require.Equal(t, "completed", state.Status)
	require.EqualValues(t, 2, state.Counts["created"])
	require.EqualValues(t, 2, state.Counts["totalRead"])
	require.Len(t, state.Counts["samples"], 2)
	require.NotNil(t, state.SHA256)
	require.Len(t, *state.SHA256, 64)
	require.Equal(t, 2, f.entryCount(t))

	var activityCount int
	require.NoError(t, f.pool.QueryRow(t.Context(), `select count(*) from organization_activity_events where organization_id=$1 and event_type='translation_memory_imported' and target_id=$2`, f.organizationID, f.memoryID).Scan(&activityCount))
	require.Equal(t, 1, activityCount)

	require.NoError(t, f.run(t, attemptID, "import"))
	require.Equal(t, 2, f.entryCount(t))
	require.Equal(t, "completed", f.state(t, attemptID).Status)

	repeatID := f.importFile(t, "apply", "csv", readFixture(t, "crowdin-two-column.csv"), `{}`)
	require.NoError(t, f.run(t, repeatID, "import"))
	repeat := f.state(t, repeatID)
	require.Equal(t, "completed", repeat.Status)
	require.EqualValues(t, 0, repeat.Counts["created"])
	require.EqualValues(t, 2, repeat.Counts["skipped"])
	require.Equal(t, 2, f.entryCount(t))
}

func TestMemoryImportUpdatesEntriesByExternalKey(t *testing.T) {
	f := newMemoryFixture(t)
	firstID := f.importFile(t, "apply", "tmx", tmxDocument(tmxUnit("u1", "Discount", "Giảm giá"), tmxUnit("u2", "Cart", "Giỏ hàng")), `{}`)
	require.NoError(t, f.run(t, firstID, "import"))
	first := f.state(t, firstID)
	require.Equal(t, "completed", first.Status)
	require.NotNil(t, first.Header)
	require.Equal(t, "en", *first.Header)
	require.EqualValues(t, 2, first.Counts["created"])

	secondID := f.importFile(t, "apply", "tmx", tmxDocument(tmxUnit("u1", "Discount", "Khuyến mãi"), tmxUnit("u2", "Cart", "Giỏ hàng")), `{}`)
	require.NoError(t, f.run(t, secondID, "import"))
	second := f.state(t, secondID)
	require.Equal(t, "completed", second.Status)
	require.EqualValues(t, 2, second.Counts["updated"])
	require.EqualValues(t, 0, second.Counts["created"])

	var target string
	var version int
	require.NoError(t, f.pool.QueryRow(t.Context(), `select target_text, version from memory_entries where memory_id=$1 and external_key='tmx:u1:vi'`, f.memoryID).Scan(&target, &version))
	require.Equal(t, "Khuyến mãi", target)
	require.Equal(t, 2, version)
	require.Equal(t, 2, f.entryCount(t))
}

func TestMemoryImportPreviewDoesNotWriteEntries(t *testing.T) {
	f := newMemoryFixture(t)
	attemptID := f.importFile(t, "preview", "csv", readFixture(t, "crowdin-two-column.csv"), `{}`)
	require.NoError(t, f.run(t, attemptID, "import"))
	state := f.state(t, attemptID)
	require.Equal(t, "preview_completed", state.Status)
	require.EqualValues(t, 2, state.Counts["created"])
	require.Zero(t, f.entryCount(t))
}

func TestMemoryImportTruncatesToMaxUnitsAndRecordsDiagnostics(t *testing.T) {
	f := newMemoryFixture(t)
	attemptID := f.importFile(t, "apply", "csv", readFixture(t, "crowdin-two-column.csv"), `{"maxUnits":1}`)
	require.NoError(t, f.run(t, attemptID, "import"))
	state := f.state(t, attemptID)
	require.Equal(t, "completed", state.Status)
	require.EqualValues(t, 1, state.Counts["created"])
	require.EqualValues(t, 1, state.Counts["warned"])
	require.Equal(t, 1, f.entryCount(t))
	require.Equal(t, []string{"truncated_units"}, f.diagnosticCodes(t, attemptID))
}

func TestMemoryImportMarksPartialSuccessForInvalidUnits(t *testing.T) {
	f := newMemoryFixture(t)
	invalid := `<tu tuid="broken"><tuv xml:lang="en"><seg>Only source</seg></tuv></tu>`
	attemptID := f.importFile(t, "apply", "tmx", tmxDocument(tmxUnit("ok", "Save", "Lưu"), invalid), `{}`)
	require.NoError(t, f.run(t, attemptID, "import"))
	state := f.state(t, attemptID)
	require.Equal(t, "partially_successful", state.Status)
	require.EqualValues(t, 1, state.Counts["failed"])
	require.Equal(t, 1, f.entryCount(t))
	require.Equal(t, []string{"invalid_tu"}, f.diagnosticCodes(t, attemptID))
}

func TestMemoryImportPermanentFailures(t *testing.T) {
	tests := []struct {
		name    string
		mode    string
		format  string
		archive bool
	}{
		{name: "unsupported format", mode: "apply", format: "xliff"},
		{name: "unsupported mode", mode: "replace", format: "csv"},
		{name: "archived memory", mode: "apply", format: "csv", archive: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f := newMemoryFixture(t)
			if tt.archive {
				f.exec(t, `update memories set status='archived' where id=$1`, f.memoryID)
			}
			attemptID := f.importFile(t, tt.mode, tt.format, readFixture(t, "crowdin-two-column.csv"), `{}`)
			err := f.run(t, attemptID, "import")
			require.Error(t, err)
			require.True(t, isPermanentMemoryInterchangeFailure(err))
			state := f.state(t, attemptID)
			require.Equal(t, "failed", state.Status)
			require.NotNil(t, state.FailureCode)
			require.Equal(t, "memory_interchange_failed", *state.FailureCode)
			require.Zero(t, f.entryCount(t))
		})
	}
}

func TestMemoryImportRequeuesRetryableFailures(t *testing.T) {
	f := newMemoryFixture(t)
	attemptID := f.attempt(t, "import", "apply", "csv", "memory-interchange/missing.csv", `{}`)
	err := f.run(t, attemptID, "import")
	require.ErrorIs(t, err, objectstore.ErrNotFound)
	require.False(t, isPermanentMemoryInterchangeFailure(err))
	state := f.state(t, attemptID)
	require.Equal(t, "queued", state.Status)
	require.NotNil(t, state.FailureCode)
	require.Equal(t, "memory_interchange_retryable", *state.FailureCode)

	f.putObject(t, "memory-interchange/missing.csv", readFixture(t, "crowdin-two-column.csv"))
	require.NoError(t, f.run(t, attemptID, "import"))
	require.Equal(t, "completed", f.state(t, attemptID).Status)
}

func (f memoryFixture) failureMessage(t *testing.T, attemptID string) string {
	t.Helper()
	var message *string
	require.NoError(t, f.pool.QueryRow(t.Context(), `select failure_message from memory_import_attempts where id=$1`, attemptID).Scan(&message))
	require.NotNil(t, message)
	return *message
}

func TestMemoryImportRejectsEmptyObject(t *testing.T) {
	f := newMemoryFixture(t)
	attemptID := f.importFile(t, "apply", "csv", nil, `{}`)
	err := f.run(t, attemptID, "import")
	require.EqualError(t, err, "memory import object is empty")
	require.True(t, isPermanentMemoryInterchangeFailure(err))
	require.Equal(t, "failed", f.state(t, attemptID).Status)
	require.Equal(t, "memory import object is empty", f.failureMessage(t, attemptID))
}

func TestMemoryImportFailsUnparseableTMX(t *testing.T) {
	for _, mode := range []string{"apply", "preview"} {
		t.Run(mode, func(t *testing.T) {
			f := newMemoryFixture(t)
			attemptID := f.importFile(t, mode, "tmx", []byte(`<tmx><body></tmx>`), `{}`)
			err := f.run(t, attemptID, "import")
			require.True(t, isPermanentMemoryInterchangeFailure(err))
			state := f.state(t, attemptID)
			require.Equal(t, "failed", state.Status)
			require.Equal(t, "memory_interchange_failed", *state.FailureCode)
			require.Equal(t, []string{"invalid_tmx"}, f.diagnosticCodes(t, attemptID))
			require.Zero(t, f.entryCount(t))
		})
	}
}

func TestMemoryImportFailsCSVWithoutTranslationColumn(t *testing.T) {
	f := newMemoryFixture(t)
	body := []byte("source_locale,target_locale,source_text,context\nen,vi,Archive,Button\n")
	for _, mode := range []string{"preview", "apply"} {
		attemptID := f.importFile(t, mode, "csv", body, `{}`)
		require.True(t, isPermanentMemoryInterchangeFailure(f.run(t, attemptID, "import")))
		require.Equal(t, "failed", f.state(t, attemptID).Status)
		require.Equal(t, []string{"missing_columns"}, f.diagnosticCodes(t, attemptID))
	}
	require.Zero(t, f.entryCount(t))
}

func TestMemoryImportRejectsArchivedMemoryAndModeBeforeWritingDiagnostics(t *testing.T) {
	invalid := tmxDocument(tmxUnit("ok", "Save", "Lưu"), `<tu tuid="broken"><tuv xml:lang="en"><seg>Only source</seg></tuv></tu>`)
	tests := []struct {
		name    string
		mode    string
		archive bool
		wantErr string
	}{
		{name: "archived memory", mode: "apply", archive: true, wantErr: "translation memory is archived"},
		{name: "unsupported mode", mode: "replace", wantErr: `memory import mode "replace" is not supported`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f := newMemoryFixture(t)
			if tt.archive {
				f.exec(t, `update memories set status='archived' where id=$1`, f.memoryID)
			}
			attemptID := f.importFile(t, tt.mode, "tmx", invalid, `{}`)
			err := f.run(t, attemptID, "import")
			require.EqualError(t, err, tt.wantErr)
			require.True(t, isPermanentMemoryInterchangeFailure(err))
			require.Equal(t, "failed", f.state(t, attemptID).Status)
			require.Empty(t, f.diagnosticCodes(t, attemptID))
		})
	}
}

func TestMemoryImportUnknownLocationIsRetryable(t *testing.T) {
	f := newMemoryFixture(t)
	attemptID := f.attempt(t, "import", "apply", "csv", "memory-interchange/a.csv", `{}`)
	f.exec(t, `update memory_import_attempts set source_object_location='retired' where id=$1`, attemptID)
	err := f.run(t, attemptID, "import")
	require.ErrorIs(t, err, objectstore.ErrUnknownLocation)
	require.Equal(t, "queued", f.state(t, attemptID).Status)
}

func TestMemoryInterchangeIgnoresUnknownOrMismatchedAttempts(t *testing.T) {
	f := newMemoryFixture(t)
	require.NoError(t, f.run(t, uuid.NewString(), "import"))
	exportID := f.attempt(t, "export", "apply", "csv", "", `{}`)
	require.NoError(t, f.run(t, exportID, "import"))
	require.Equal(t, "queued", f.state(t, exportID).Status)
}

func (f memoryFixture) seedEntry(t *testing.T, sourceLocale, targetLocale, source, target string) {
	t.Helper()
	f.exec(t, `insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, match_score, provenance)
		values ($1, $2, $3, $4, $4, $5, 90, 'manual')`, f.memoryID, sourceLocale, targetLocale, source, target)
}

func (f memoryFixture) readResult(t *testing.T, key string) string {
	t.Helper()
	body, _, err := f.store.Get(t.Context(), key)
	require.NoError(t, err)
	defer func() { _ = body.Close() }()
	data, err := io.ReadAll(body)
	require.NoError(t, err)
	return string(data)
}

func TestMemoryExportWritesFilteredCSV(t *testing.T) {
	f := newMemoryFixture(t)
	f.exec(t, `update memories set name='Product TM / 2026' where id=$1`, f.memoryID)
	f.seedEntry(t, "en-US", "fr-FR", "Hello", "Bonjour")
	f.seedEntry(t, "en-US", "de-DE", "Hello", "Hallo")
	attemptID := f.attempt(t, "export", "apply", " CSV ", "", `{"sourceLocale":"en_US","targetLocale":"fr_FR"}`)

	require.NoError(t, f.run(t, attemptID, "export"))
	state := f.state(t, attemptID)
	require.Equal(t, "completed", state.Status)
	require.EqualValues(t, 1, state.Counts["entries"])
	require.NotNil(t, state.ResultKey)
	require.Equal(t, "memory-interchange/local/"+f.memoryID+"/export/"+attemptID+".csv", *state.ResultKey)
	require.Equal(t, "Product-TM---2026.csv", *state.ResultName)
	require.Equal(t, "text/csv; charset=utf-8", *state.ResultType)
	body := f.readResult(t, *state.ResultKey)
	require.Contains(t, body, "Bonjour")
	require.NotContains(t, body, "Hallo")
}

func TestMemoryExportDefaultsToTMX(t *testing.T) {
	f := newMemoryFixture(t)
	f.seedEntry(t, "en", "vi", "Discount", "Khuyến mãi")
	attemptID := f.attempt(t, "export", "apply", "", "", `{"sourceLocale":"  ","targetLocale":7}`)

	require.NoError(t, f.run(t, attemptID, "export"))
	state := f.state(t, attemptID)
	require.Equal(t, "completed", state.Status)
	require.Equal(t, "application/x-tmx+xml; charset=utf-8", *state.ResultType)
	require.Equal(t, "Product-TM.tmx", *state.ResultName)
	require.Contains(t, f.readResult(t, *state.ResultKey), "Khuyến mãi")
}

func TestHandleProcessesMessagesEndToEnd(t *testing.T) {
	f := newMemoryFixture(t)
	attemptID := f.importFile(t, "apply", "csv", readFixture(t, "crowdin-two-column.csv"), `{}`)
	failingID := f.importFile(t, "apply", "xliff", readFixture(t, "crowdin-two-column.csv"), `{}`)
	handler := &memoryInterchangeHandler{logger: discardLogger(), database: &databaseConnection{pool: f.pool}, objects: f.objects}
	message := func(id string) string {
		return `{"schemaVersion":1,"attemptId":"` + id + `","operation":"import"}`
	}

	response, err := handler.Handle(t.Context(), events.SQSEvent{Records: []events.SQSMessage{
		{MessageId: "ok", Body: message(attemptID)},
		{MessageId: "duplicate", Body: message(attemptID)},
		{MessageId: "permanent", Body: message(failingID)},
	}})
	require.NoError(t, err)
	require.Equal(t, []batchItemFailure{{ItemIdentifier: "permanent"}}, response.BatchItemFailures)
	require.Equal(t, "completed", f.state(t, attemptID).Status)
	require.Equal(t, "failed", f.state(t, failingID).Status)
	require.Equal(t, 2, f.entryCount(t))
}

type entryReview struct {
	Status     string
	Target     string
	ReviewedBy *string
	Metadata   map[string]any
}

func (f memoryFixture) entryReview(t *testing.T, source string) entryReview {
	t.Helper()
	var entry entryReview
	var metadata []byte
	require.NoError(t, f.pool.QueryRow(t.Context(), `select review_status, target_text, reviewed_by_user_id::text, metadata from memory_entries where memory_id=$1 and source_text=$2`, f.memoryID, source).
		Scan(&entry.Status, &entry.Target, &entry.ReviewedBy, &metadata))
	require.NoError(t, json.Unmarshal(metadata, &entry.Metadata))
	return entry
}

func TestMemoryImportDefaultsToPendingReview(t *testing.T) {
	f := newMemoryFixture(t)
	attemptID := f.importFile(t, "apply", "tmx", tmxDocument(tmxUnit("u1", "Discount", "Giảm giá")), `{}`)
	require.NoError(t, f.run(t, attemptID, "import"))
	entry := f.entryReview(t, "Discount")
	require.Equal(t, "pending", entry.Status)
	require.Nil(t, entry.ReviewedBy)

	approvedID := f.importFile(t, "apply", "tmx", tmxDocument(tmxUnit("u2", "Cart", "Giỏ hàng")), `{"reviewStatus":"approved"}`)
	require.NoError(t, f.run(t, approvedID, "import"))
	entry = f.entryReview(t, "Cart")
	require.Equal(t, "approved", entry.Status)
	require.NotNil(t, entry.ReviewedBy)
	require.Equal(t, f.userID, *entry.ReviewedBy)
}

func TestMemoryImportUnitStatusCanOnlyBeStricter(t *testing.T) {
	f := newMemoryFixture(t)
	unit := `<tu tuid="u1"><prop type="x-review-status">rejected</prop><tuv xml:lang="en"><seg>Discount</seg></tuv><tuv xml:lang="vi"><seg>Giảm giá</seg></tuv></tu>`
	attemptID := f.importFile(t, "apply", "tmx", tmxDocument(unit), `{"reviewStatus":"approved"}`)
	require.NoError(t, f.run(t, attemptID, "import"))
	require.Equal(t, "rejected", f.entryReview(t, "Discount").Status)
}

func TestMemoryImportUpdateResetsReviewStatus(t *testing.T) {
	f := newMemoryFixture(t)
	firstID := f.importFile(t, "apply", "tmx", tmxDocument(tmxUnit("u1", "Discount", "Giảm giá")), `{"reviewStatus":"approved"}`)
	require.NoError(t, f.run(t, firstID, "import"))
	f.exec(t, `update memory_entries set review_status='rejected' where memory_id=$1`, f.memoryID)

	secondID := f.importFile(t, "apply", "tmx", tmxDocument(tmxUnit("u1", "Discount", "Khuyến mãi")), `{}`)
	require.NoError(t, f.run(t, secondID, "import"))
	require.EqualValues(t, 1, f.state(t, secondID).Counts["updated"])
	entry := f.entryReview(t, "Discount")
	require.Equal(t, "Khuyến mãi", entry.Target)
	require.Equal(t, "pending", entry.Status)
	require.Nil(t, entry.ReviewedBy)
}

func TestMemoryImportConflictModes(t *testing.T) {
	f := newMemoryFixture(t)
	f.seedEntry(t, "en", "vi", "Discount", "Giảm giá")
	other := []byte("source_locale,target_locale,source_text,target_text\nen,vi,Discount,Khuyến mãi\n")

	// add (default) keeps the existing entry, even from another tool's newer file.
	addID := f.importFile(t, "apply", "csv", other, `{}`)
	require.NoError(t, f.run(t, addID, "import"))
	require.EqualValues(t, 1, f.state(t, addID).Counts["skipped"])
	require.EqualValues(t, 1, f.state(t, addID).Counts["warned"])
	require.Equal(t, []string{memoryinterchange.IMPORT_ISSUE_CODE_SOURCE_EXISTS}, f.diagnosticCodes(t, addID))
	require.Equal(t, "Giảm giá", f.entryReview(t, "Discount").Target)

	// Re-importing the translation the memory already holds skips it without a warning.
	sameID := f.importFile(t, "apply", "csv", []byte("source_locale,target_locale,source_text,target_text\nen,vi,Discount,Giảm giá\n"), `{}`)
	require.NoError(t, f.run(t, sameID, "import"))
	require.EqualValues(t, 1, f.state(t, sameID).Counts["skipped"])
	require.Empty(t, f.diagnosticCodes(t, sameID))

	// The preview counts what overwrite would do without writing.
	previewID := f.importFile(t, "preview", "csv", other, `{"conflictMode":"overwrite"}`)
	require.NoError(t, f.run(t, previewID, "import"))
	require.EqualValues(t, 1, f.state(t, previewID).Counts["updated"])
	require.Equal(t, "Giảm giá", f.entryReview(t, "Discount").Target)

	overwriteID := f.importFile(t, "apply", "csv", other, `{"conflictMode":"overwrite"}`)
	require.NoError(t, f.run(t, overwriteID, "import"))
	require.EqualValues(t, 1, f.state(t, overwriteID).Counts["updated"])
	entry := f.entryReview(t, "Discount")
	require.Equal(t, "Khuyến mãi", entry.Target)
	require.Equal(t, "pending", entry.Status)
	require.Equal(t, 1, f.entryCount(t))
}

func TestMemoryImportRejectsInvalidOptions(t *testing.T) {
	for _, options := range []string{`{"reviewStatus":"rejected"}`, `{"conflictMode":"merge"}`} {
		f := newMemoryFixture(t)
		attemptID := f.importFile(t, "apply", "csv", readFixture(t, "crowdin-two-column.csv"), options)
		err := f.run(t, attemptID, "import")
		require.True(t, isPermanentMemoryInterchangeFailure(err), options)
		require.Zero(t, f.entryCount(t))
	}
}

func TestMemoryImportKeepsTMXMetadata(t *testing.T) {
	f := newMemoryFixture(t)
	unit := `<tu tuid="u1" creationdate="20240102T030405Z" creationid="alice" changedate="20240203T040506Z" changeid="bob">` +
		`<prop type="x-context">checkout.button</prop>` +
		`<tuv xml:lang="en"><seg>Pay</seg></tuv><tuv xml:lang="vi"><seg>Thanh toán</seg></tuv></tu>`
	attemptID := f.importFile(t, "apply", "tmx", tmxDocument(unit), `{"reviewStatus":"approved"}`)
	require.NoError(t, f.run(t, attemptID, "import"))
	require.Equal(t, map[string]any{
		"context":           "checkout.button",
		"externalCreatedAt": "2024-01-02T03:04:05Z",
		"externalUpdatedAt": "2024-02-03T04:05:06Z",
		"externalCreatedBy": "alice",
		"externalUpdatedBy": "bob",
	}, f.entryReview(t, "Pay").Metadata)

	exportID := f.attempt(t, "export", "apply", "tmx", "", `{}`)
	require.NoError(t, f.run(t, exportID, "export"))
	body := f.readResult(t, *f.state(t, exportID).ResultKey)
	require.Contains(t, body, `creationdate="20240102T030405Z" creationid="alice" changedate="20240203T040506Z" changeid="bob"`)
	require.Contains(t, body, `<prop type="x-context">checkout.button</prop>`)
}

func TestMemoryExportDefaultsToApprovedEntries(t *testing.T) {
	f := newMemoryFixture(t)
	f.seedEntry(t, "en", "vi", "Discount", "Khuyến mãi")
	f.seedEntry(t, "en", "vi", "Cart", "Giỏ hàng")
	f.seedEntry(t, "en-US", "fr-FR", "Pay", "Payer")
	f.exec(t, `update memory_entries set review_status='pending' where memory_id=$1 and source_text='Cart'`, f.memoryID)
	f.exec(t, `update memory_entries set review_status='rejected' where memory_id=$1 and source_text='Pay'`, f.memoryID)

	defaultID := f.attempt(t, "export", "apply", "tmx", "", `{}`)
	require.NoError(t, f.run(t, defaultID, "export"))
	state := f.state(t, defaultID)
	require.EqualValues(t, 1, state.Counts["entries"])
	body := f.readResult(t, *state.ResultKey)
	require.Contains(t, body, "Khuyến mãi")
	require.NotContains(t, body, "Giỏ hàng")
	require.NotContains(t, body, "Payer")

	allID := f.attempt(t, "export", "apply", "tmx", "", `{"reviewStatus":"all"}`)
	require.NoError(t, f.run(t, allID, "export"))
	body = f.readResult(t, *f.state(t, allID).ResultKey)
	require.Contains(t, body, `<prop type="x-review-status">pending</prop>`)
	require.Contains(t, body, `<prop type="x-review-status">rejected</prop>`)
	// Units have different source locales, so the header says *all* and each unit names its own.
	require.Contains(t, body, `srclang="*all*"`)
	require.Contains(t, body, `srclang="en-US"`)

	// Re-importing that export keeps drafts and rejected entries out of approved memory.
	g := newMemoryFixture(t)
	importID := g.importFile(t, "apply", "tmx", []byte(body), `{"reviewStatus":"approved"}`)
	require.NoError(t, g.run(t, importID, "import"))
	require.Equal(t, "approved", g.entryReview(t, "Discount").Status)
	require.Equal(t, "pending", g.entryReview(t, "Cart").Status)
	pay := g.entryReview(t, "Pay")
	require.Equal(t, "rejected", pay.Status)
	var sourceLocale string
	require.NoError(t, g.pool.QueryRow(t.Context(), `select source_locale from memory_entries where memory_id=$1 and source_text='Pay'`, g.memoryID).Scan(&sourceLocale))
	require.Equal(t, "en-US", sourceLocale)

	invalidID := f.attempt(t, "export", "apply", "tmx", "", `{"reviewStatus":"draft"}`)
	require.True(t, isPermanentMemoryInterchangeFailure(f.run(t, invalidID, "export")))
}

// A TMX unit's x-context is part of the entry's context_key, so the same source in two contexts
// imports as two entries, and re-importing either one finds it instead of hitting the unique index.
func TestMemoryImportKeysUnitsByContext(t *testing.T) {
	f := newMemoryFixture(t)
	tmx := func(bankTarget string) []byte {
		return []byte(`<?xml version="1.0"?><tmx version="1.4"><header srclang="en"/><body>` +
			`<tu><prop type="x-context">finance</prop><tuv xml:lang="en"><seg>bank</seg></tuv><tuv xml:lang="fr"><seg>` + bankTarget + `</seg></tuv></tu>` +
			`<tu><prop type="x-context">river</prop><tuv xml:lang="en"><seg>bank</seg></tuv><tuv xml:lang="fr"><seg>rive</seg></tuv></tu>` +
			`</body></tmx>`)
	}

	firstID := f.importFile(t, "apply", "tmx", tmx("banque"), `{}`)
	require.NoError(t, f.run(t, firstID, "import"))
	require.EqualValues(t, 2, f.state(t, firstID).Counts["created"])
	require.Equal(t, 2, f.entryCount(t))

	againID := f.importFile(t, "apply", "tmx", tmx("établissement bancaire"), `{}`)
	require.NoError(t, f.run(t, againID, "import"))
	state := f.state(t, againID)
	require.Equal(t, "completed", state.Status)
	require.EqualValues(t, 0, state.Counts["created"])
	require.EqualValues(t, 2, state.Counts["skipped"])
	require.Equal(t, []string{memoryinterchange.IMPORT_ISSUE_CODE_SOURCE_EXISTS}, f.diagnosticCodes(t, againID))

	overwriteID := f.importFile(t, "apply", "tmx", tmx("établissement bancaire"), `{"conflictMode":"overwrite"}`)
	require.NoError(t, f.run(t, overwriteID, "import"))
	require.EqualValues(t, 2, f.state(t, overwriteID).Counts["updated"])
	require.Equal(t, 2, f.entryCount(t))
}

func TestMemoryExportRoundTripsXLSXAndXLIFF(t *testing.T) {
	options := `{"sourceLocale":"en","targetLocale":"ja","reviewStatus":"all","metadata":"keys,context,project,author,dates","visibleProjects":"all"}`
	for _, format := range []string{"xlsx", "xliff"} {
		t.Run(format, func(t *testing.T) {
			f := newMemoryFixture(t)
			f.seedEntry(t, "en", "ja", "Discount", "割引 🎉")
			f.seedEntry(t, "en", "ar", "Discount", "خصم")
			f.exec(t, `update memory_entries set review_status='pending', external_key='discount:ja', metadata='{"segmentKey":"cart.discount","context":"Label"}'::jsonb where memory_id=$1 and target_locale='ja'`, f.memoryID)

			exportID := f.attempt(t, "export", "export", format, "", options)
			require.NoError(t, f.run(t, exportID, "export"))
			state := f.state(t, exportID)
			require.Equal(t, "completed", state.Status)
			require.EqualValues(t, 1, state.Counts["entries"])
			body := []byte(f.readResult(t, *state.ResultKey))

			// The same memory recognizes its own entry; a new memory gets a full copy.
			againID := f.importFile(t, "apply", format, body, `{"reviewStatus":"approved"}`)
			require.NoError(t, f.run(t, againID, "import"))
			require.Equal(t, 2, f.entryCount(t))

			g := newMemoryFixture(t)
			importID := g.importFile(t, "apply", format, body, `{"reviewStatus":"approved"}`)
			require.NoError(t, g.run(t, importID, "import"))
			entry := g.entryReview(t, "Discount")
			require.Equal(t, "割引 🎉", entry.Target)
			require.Equal(t, "pending", entry.Status)
			require.Equal(t, "cart.discount", entry.Metadata["segmentKey"])
			require.Equal(t, "Label", entry.Metadata["context"])
		})
	}
}

func TestMemoryExportFailsWhenXLIFFHasSeveralLocalePairs(t *testing.T) {
	f := newMemoryFixture(t)
	f.seedEntry(t, "en", "ja", "Discount", "割引")
	f.seedEntry(t, "en", "ar", "Discount", "خصم")
	attemptID := f.attempt(t, "export", "export", "xliff", "", `{}`)
	require.Error(t, f.run(t, attemptID, "export"))
	require.Equal(t, "failed", f.state(t, attemptID).Status)
	require.Contains(t, f.failureMessage(t, attemptID), "one locale pair")
}

func TestMemoryExportNamesOnlyVisibleProjects(t *testing.T) {
	f := newMemoryFixture(t)
	f.exec(t, `insert into projects (id, organization_id, name) select 'export-project-' || $1::text, organization_id, 'Secret launch' from memories where id=$1::uuid`, f.memoryID)
	f.seedEntry(t, "en", "ja", "Discount", "割引")
	f.exec(t, `update memory_entries set metadata=jsonb_build_object('projectId', 'export-project-' || $1::text) where memory_id=$1::uuid`, f.memoryID)

	export := func(options string) string {
		attemptID := f.attempt(t, "export", "export", "csv", "", options)
		require.NoError(t, f.run(t, attemptID, "export"))
		return f.readResult(t, *f.state(t, attemptID).ResultKey)
	}
	require.Contains(t, export(`{"metadata":"project","visibleProjects":"all"}`), "Secret launch")
	require.Contains(t, export(`{"metadata":"project","visibleProjects":["export-project-`+f.memoryID+`"]}`), "Secret launch")
	require.NotContains(t, export(`{"metadata":"project","visibleProjects":["other"]}`), "Secret launch")
	require.NotContains(t, export(`{"metadata":"project"}`), "Secret launch")
	require.NotContains(t, export(`{"metadata":"keys","visibleProjects":"all"}`), "Secret launch")
}

func TestMemoryExportHoldsOnlyTheSelection(t *testing.T) {
	f := newMemoryFixture(t)
	f.seedEntry(t, "en", "ja", "Discount code", "割引コード")
	f.seedEntry(t, "en", "de", "Discount code", "Rabattcode")
	f.seedEntry(t, "en", "de", "Sign in", "Anmelden")
	f.exec(t, `update memory_entries set review_status='rejected' where memory_id=$1 and target_text='Rabattcode'`, f.memoryID)
	var id string
	require.NoError(t, f.pool.QueryRow(t.Context(), `select id::text from memory_entries where memory_id=$1 and target_text='Rabattcode'`, f.memoryID).Scan(&id))

	for name, test := range map[string]struct {
		options string
		want    []string
	}{
		"chosen entries":            {`{"reviewStatus":"all","entryIds":["` + id + `"]}`, []string{"Rabattcode"}},
		"matching entries":          {`{"reviewStatus":"all","filters":{"search":"discount"}}`, []string{"割引コード", "Rabattcode"}},
		"matching, one status":      {`{"reviewStatus":"all","filters":{"reviewStatus":"approved","targetLocale":"de"}}`, []string{"Anmelden"}},
		"matching, languages shown": {`{"reviewStatus":"all","filters":{"search":"discount"},"readLocales":["ja"]}`, []string{"割引コード"}},
		"no filters":                {`{"reviewStatus":"all","filters":{}}`, []string{"割引コード", "Rabattcode", "Anmelden"}},
	} {
		t.Run(name, func(t *testing.T) {
			attemptID := f.attempt(t, "export", "export", "csv", "", test.options)
			require.NoError(t, f.run(t, attemptID, "export"))
			body := f.readResult(t, *f.state(t, attemptID).ResultKey)
			for _, text := range []string{"割引コード", "Rabattcode", "Anmelden"} {
				require.Equal(t, slices.Contains(test.want, text), strings.Contains(body, text), text)
			}
		})
	}
	for _, options := range []string{`{"entryIds":[]}`, `{"entryIds":"x"}`, `{"filters":{"reviewStatus":"x"}}`, `{"filters":[]}`} {
		attemptID := f.attempt(t, "export", "export", "csv", "", options)
		require.Error(t, f.run(t, attemptID, "export"), options)
	}
}

func TestMemoryExportSearchDoesNotFindHiddenNames(t *testing.T) {
	f := newMemoryFixture(t)
	f.seedEntry(t, "en", "ja", "Discount", "割引")
	f.exec(t, `update memory_entries set metadata='{"externalCreatedBy":"Grace","segmentKey":"cart"}' where memory_id=$1`, f.memoryID)

	for options, found := range map[string]bool{
		`{"filters":{"search":"grace"}}`:                          true,
		`{"filters":{"search":"grace"},"hideProvenance":true}`:    false,
		`{"filters":{"search":"cart"},"hideProvenance":true}`:     true,
		`{"filters":{"search":"discount"},"hideProvenance":true}`: true,
	} {
		attemptID := f.attempt(t, "export", "export", "csv", "", options)
		require.NoError(t, f.run(t, attemptID, "export"))
		body := f.readResult(t, *f.state(t, attemptID).ResultKey)
		require.Equal(t, found, strings.Contains(body, "割引"), options)
	}
}

func TestMemoryExportHoldsOnlyTheExportersLanguages(t *testing.T) {
	f := newMemoryFixture(t)
	f.seedEntry(t, "en", "ja", "Discount", "割引")
	f.seedEntry(t, "en", "de", "Discount", "Rabatt")

	attemptID := f.attempt(t, "export", "export", "csv", "", `{"readLocales":["ja"]}`)
	require.NoError(t, f.run(t, attemptID, "export"))
	body := f.readResult(t, *f.state(t, attemptID).ResultKey)
	require.Contains(t, body, "割引")
	require.NotContains(t, body, "Rabatt")

	for _, options := range []string{`{"readLocales":"ja"}`, `{"readLocales":null}`, `{"readLocales":[1]}`} {
		attemptID = f.attempt(t, "export", "export", "csv", "", options)
		require.Error(t, f.run(t, attemptID, "export"))
		require.Equal(t, "failed", f.state(t, attemptID).Status)
	}
}

func TestMemoryImportUpdatesFileJobEntriesFromEveryFormat(t *testing.T) {
	for _, format := range []string{"csv", "xlsx", "xliff"} {
		t.Run(format, func(t *testing.T) {
			f := newMemoryFixture(t)
			f.seedEntry(t, "en", "fr", "Checkout", "Paiement")
			f.exec(t, `update memory_entries set external_key='job_1:fr:checkout.title' where memory_id=$1`, f.memoryID)
			exportID := f.attempt(t, "export", "export", format, "", `{"sourceLocale":"en","targetLocale":"fr","metadata":"keys"}`)
			require.NoError(t, f.run(t, exportID, "export"))
			candidates, _, _, err := memoryinterchange.Parse(format, f.readResult(t, *f.state(t, exportID).ResultKey))
			require.NoError(t, err)

			// A corrected source and translation update the entry, even with Keep existing.
			candidates[0].SourceText, candidates[0].TargetText = "Check out", "Payer"
			file, err := memoryinterchange.SerializeExport(format, candidates, &memoryinterchange.ExportMetadata{Keys: true})
			require.NoError(t, err)
			importID := f.importFile(t, "apply", format, file.Body, `{"conflictMode":"add"}`)
			require.NoError(t, f.run(t, importID, "import"))
			require.Equal(t, 1, f.entryCount(t))
			require.Equal(t, "Payer", f.entryReview(t, "Check out").Target)
		})
	}
}

func TestMemoryImportKeepsOtherLanguagesWhenAKeyRepeats(t *testing.T) {
	f := newMemoryFixture(t)
	header := "source_locale,target_locale,source_text,target_text,external_key\n"
	for _, row := range []string{"en,fr,Home,Accueil,home\n", "en,de,Home,Startseite,home\n"} {
		importID := f.importFile(t, "apply", "csv", []byte(header+row), `{"conflictMode":"overwrite"}`)
		require.NoError(t, f.run(t, importID, "import"))
	}
	require.Equal(t, 2, f.entryCount(t))
}
