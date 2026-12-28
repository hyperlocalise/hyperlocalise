package main

import (
	"context"
	"encoding/json"
	"net/http"
	"path"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5"
)

const (
	// importOptionNewMemory marks an attempt whose memory was made for it. The worker ignores it.
	importOptionNewMemory = "newMemory"
	// maxMappedLocales is far above the languages of any real file.
	maxMappedLocales = 500
)

// localeMapping validates the payload's language mapping and returns it with canonical locales. It
// is nil when the request has none.
func (payload memoryImportPayload) localeMapping() (memoryinterchange.LocaleMapping, error) {
	if payload.LocaleMapping == nil {
		return nil, nil
	}
	invalid := memoryFailure(400, "invalid_memory_import_locale_mapping", "Every language of the file must be mapped to a valid locale or skipped")
	if len(payload.LocaleMapping) > maxMappedLocales {
		return nil, invalid
	}
	mapping := make(memoryinterchange.LocaleMapping, len(payload.LocaleMapping))
	for fileLocale, locale := range payload.LocaleMapping {
		if _, ok := memoryinterchange.CanonicalLocale(fileLocale); !ok {
			return nil, invalid
		}
		if locale == nil {
			mapping[fileLocale] = nil
			continue
		}
		canonical, ok := memoryinterchange.CanonicalLocale(*locale)
		if !ok {
			return nil, invalid
		}
		mapping[fileLocale] = &canonical
	}
	return mapping, nil
}

// cancelMemoryImport ends an import that has not written anything: one still waiting for its file,
// or a preview. When the memory was made for the import, it is deleted too, as long as nothing else
// uses it. A failed import has nothing left to cancel, except such a memory.
func (api *memoryAPI) cancelMemoryImport(ctx context.Context, actor memoryActor, m memoryRecord, attemptID string) (any, int, error) {
	memoryDeleted := false
	err := pgx.BeginFunc(ctx, api.pool, func(tx pgx.Tx) error {
		// The attempt is locked before the memory: the worker takes its locks in that order too.
		var status, mode string
		var newMemory bool
		if err := tx.QueryRow(ctx, `select status, mode, coalesce((options->>$5)::boolean, false) from memory_import_attempts where id=$1 and organization_id=$2 and memory_id=$3 and created_by_user_id=$4 and operation='import' for update`,
			attemptID, actor.organizationID, m.ID, actor.userID, importOptionNewMemory).Scan(&status, &mode, &newMemory); err != nil {
			return err
		}
		pending := status == "upload_pending" || status == "preview_completed" ||
			(mode == "preview" && (status == "queued" || status == "running"))
		if pending {
			if _, err := tx.Exec(ctx, `update memory_import_attempts set status='failed', failure_code='memory_import_cancelled', completed_at=now() where id=$1`, attemptID); err != nil {
				return err
			}
		}
		if newMemory && (pending || status == "failed") {
			// The lock holds back new entries, which need the memory's row, so the memory is still
			// empty when it is deleted.
			if _, err := tx.Exec(ctx, `select 1 from memories where id=$1 for update`, m.ID); err != nil {
				return err
			}
			deleted, err := tx.Exec(ctx, `
				delete from memories m
				where m.id=$1 and m.organization_id=$2 and m.source='native' and m.created_by_user_id=$3
				  and not exists (select 1 from memory_entries e where e.memory_id=m.id)
				  and not exists (select 1 from project_memories p where p.memory_id=m.id)
				  and not exists (select 1 from project_template_memories t where t.memory_id=m.id)
				  and not exists (select 1 from memory_import_attempts a where a.memory_id=m.id and a.status<>'failed')`,
				m.ID, actor.organizationID, actor.userID)
			if err != nil {
				return err
			}
			memoryDeleted = deleted.RowsAffected() > 0
		}
		if !pending && !memoryDeleted {
			return memoryFailure(409, "memory_import_not_cancellable", "The memory import cannot be cancelled")
		}
		return nil
	})
	if err != nil {
		return nil, 0, err
	}
	if memoryDeleted {
		api.publishActivity(ctx, activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "translation_memory_deleted",
			OrganizationID: actor.organizationID,
			Payload:        map[string]any{"name": m.Name, "resourceId": m.ID},
			TargetID:       m.ID,
			TargetKind:     "translation_memory",
		})
	}
	return map[string]any{
		"attemptId": attemptID, "operation": "import", "mode": "cancel", "status": "failed", "memoryDeleted": memoryDeleted,
	}, http.StatusOK, nil
}

// downloadMemoryImportReport signs the CSV list of every change an import makes, or of the units it
// skipped.
func (api *memoryAPI) downloadMemoryImportReport(ctx context.Context, actor memoryActor, m memoryRecord, attemptID string, skippedOnly bool) (any, int, error) {
	readyField, key, suffix := "reportReady", memoryinterchange.ImportReportKey(m.ID, attemptID), "-changes.csv"
	if skippedOnly {
		readyField, key, suffix = "skippedReportReady", memoryinterchange.ImportSkippedReportKey(m.ID, attemptID), "-skipped.csv"
	}
	var status string
	var location, sourceFilename *string
	var ready bool
	if err := api.pool.QueryRow(ctx, `select status, source_object_location, source_filename, coalesce((counts->>$4)::boolean, false) from memory_import_attempts where id=$1 and memory_id=$2 and organization_id=$3`,
		attemptID, m.ID, actor.organizationID, readyField).Scan(&status, &location, &sourceFilename, &ready); err != nil {
		return nil, 0, err
	}
	if !ready || location == nil || *location == "" {
		return nil, 0, memoryFailure(400, "memory_download_unsupported", "This run has no file to download")
	}
	if status == "queued" || status == "running" {
		return nil, 0, memoryFailure(409, "memory_interchange_not_ready", "The memory interchange result is not ready")
	}
	// The report holds every language of the file.
	if m.readLocales != nil {
		return nil, 0, memoryFailure(403, "memory_export_language_forbidden", "This report can hold languages that are not shared with you.")
	}
	signer, err := api.objects.Presigner(*location)
	if err != nil {
		return nil, 0, err
	}
	signed, err := signer.PresignDownload(ctx, key, MEMORY_INTERCHANGE_DOWNLOAD_TTL)
	if err != nil {
		return nil, 0, err
	}
	name := "memory-import"
	if base := path.Base(strings.ReplaceAll(stringOrEmpty(sourceFilename), `\`, "/")); base != "." && base != "/" {
		name = strings.TrimSuffix(base, path.Ext(base))
	}
	filename := name + suffix
	return memoryInterchangeDownloadResponse{URL: signed.URL, Method: signed.Method, ExpiresAt: signed.ExpiresAt, Filename: &filename}, http.StatusOK, nil
}

// visibleAttemptCounts removes the named fields, and the sample texts in languages the reader may
// not see.
func visibleAttemptCounts(counts any, readLocales []string, without ...string) any {
	raw, ok := counts.(json.RawMessage)
	if !ok || (readLocales == nil && len(without) == 0) {
		return counts
	}
	var fields map[string]json.RawMessage
	if json.Unmarshal(raw, &fields) != nil {
		return counts
	}
	for _, name := range without {
		delete(fields, name)
	}
	if readLocales != nil {
		for _, name := range []string{"samples", "sampleChanges"} {
			var samples []map[string]any
			if len(fields[name]) == 0 || json.Unmarshal(fields[name], &samples) != nil {
				delete(fields, name)
				continue
			}
			samples = slices.DeleteFunc(samples, func(sample map[string]any) bool {
				locale, _ := sample["targetLocale"].(string)
				return !slices.Contains(readLocales, locale)
			})
			fields[name], _ = json.Marshal(samples)
		}
	}
	return fields
}
