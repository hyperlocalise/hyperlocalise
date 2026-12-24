package projecttm

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/jackc/pgx/v5"
)

// memoryMaxNormalizedBytes: a unit whose normalized source is longer is not written, since it
// would overflow the btree index and fail its whole batch (FILE_TRANSLATION_MEMORY_MAX_NORMALIZED_BYTES).
const memoryMaxNormalizedBytes = 2000

// MemoryString is one finished string bound for the memory.
type MemoryString struct {
	Key        string
	SourceText string
	TargetText string
}

// MemoryPersistInput is one batch of a language's finished strings to write into the project's
// memory as drafts.
type MemoryPersistInput struct {
	ProjectID      string
	JobID          string
	SourceLocale   string
	TargetLocale   string
	SourcePath     string
	SourceFileHash string
	Strings        []MemoryString
}

// PersistMemoryEntries writes a batch of a file job's finished strings into the memories the
// project writes to, as drafts for review: provenance file_job, review status pending. An approved
// unit is never overwritten. Hidden keys, blank sides and sources too long to index are skipped. A
// project with no memory at all gets its own writable one; one with only read-only memories gets
// nothing (persistFileTranslationMemoryEntries). It returns the units written. Answers saved for
// review because they break a glossary term are the caller's to leave out.
func PersistMemoryEntries(ctx context.Context, db TxDB, in MemoryPersistInput) (int, error) {
	units := make([]MemoryString, 0, len(in.Strings))
	for _, unit := range in.Strings {
		if strings.TrimSpace(unit.SourceText) == "" || strings.TrimSpace(unit.TargetText) == "" ||
			len(memoryinterchange.NormalizeSourceText(unit.SourceText)) > memoryMaxNormalizedBytes {
			continue
		}
		units = append(units, unit)
	}
	if len(units) == 0 {
		return 0, nil
	}
	keys := make([]string, len(units))
	for i, unit := range units {
		keys[i] = unit.Key
	}
	hidden, err := hiddenKeys(ctx, db, in.ProjectID, in.JobID, in.SourcePath, keys)
	if err != nil {
		return 0, err
	}
	entries := make([]projectmemory.Entry, 0, len(units))
	for _, unit := range units {
		if _, ok := hidden[unit.Key]; ok {
			continue
		}
		sum := sha256.Sum256([]byte(unit.SourceText))
		entries = append(entries, projectmemory.Entry{
			TargetLocale: in.TargetLocale,
			SourceText:   unit.SourceText,
			TargetText:   unit.TargetText,
			ExternalKey:  in.JobID + ":" + in.TargetLocale + ":" + unit.Key,
			// Each key is its own unit (context_key), so one source text keeps every translation.
			SegmentKey: unit.Key,
			Metadata: map[string]any{
				"projectId":      in.ProjectID,
				"sourcePath":     in.SourcePath,
				"sourceFileHash": in.SourceFileHash,
				"jobId":          in.JobID,
				"sourceTextHash": hex.EncodeToString(sum[:]),
				"targetLocale":   in.TargetLocale,
			},
		})
	}
	if len(entries) == 0 {
		return 0, nil
	}
	memoryIDs, err := draftMemoryIDs(ctx, db, in.ProjectID)
	if err != nil {
		return 0, err
	}
	written := 0
	for _, memoryID := range memoryIDs {
		n, err := projectmemory.UpsertPending(ctx, db, memoryID, in.SourceLocale, projectmemory.ProvenanceFileJob, entries)
		written += n
		if err != nil {
			return written, err
		}
	}
	return written, nil
}

// hiddenKeys are the keys among keys hidden in the file bound on the job (the version branch it
// translates), or, without one in this project, in the file at sourcePath on the default branch
// (listHiddenKeysForSourcePath).
func hiddenKeys(ctx context.Context, db DB, projectID, jobID, sourcePath string, keys []string) (map[string]struct{}, error) {
	var fileID string
	err := db.QueryRow(ctx, `
		select v.repository_source_file_id::text
		from translation_job_details d
		join repository_source_file_versions v on v.id = d.source_file_version_id
		where d.job_id = $1 and v.project_id = $2 limit 1`, jobID, projectID).Scan(&fileID)
	if errors.Is(err, pgx.ErrNoRows) {
		err = db.QueryRow(ctx, `
			select id::text from repository_source_files
			where project_id = $1 and source_path = $2 and branch_name = $3 limit 1`,
			projectID, sourcePath, defaultBranch).Scan(&fileID)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return map[string]struct{}{}, nil
	}
	if err != nil {
		return nil, err
	}
	hidden := map[string]struct{}{}
	for _, batch := range chunk(keys, WriteBatchSize) {
		rows, err := db.Query(ctx, `
			select key from project_translation_keys
			where project_id = $1 and repository_source_file_id = $2 and is_hidden and key = any($3::text[])`,
			projectID, fileID, batch)
		if err != nil {
			return nil, err
		}
		names, err := collectStrings(rows)
		if err != nil {
			return nil, err
		}
		for _, name := range names {
			hidden[name] = struct{}{}
		}
	}
	return hidden, nil
}

// draftMemoryIDs are the memories a job's drafts go into: the project's writable attachments
// that are active native memories, so drafts never land in a shared memory it only reads. A
// project with no memory at all gets its own writable one.
func draftMemoryIDs(ctx context.Context, db TxDB, projectID string) ([]string, error) {
	writable, err := writableMemoryIDs(ctx, db, projectID)
	if err != nil {
		return nil, err
	}
	if len(writable) == 0 {
		attached, err := AttachedMemoryIDs(ctx, db, projectID)
		if err != nil || len(attached) > 0 {
			return nil, err
		}
		writable, err = ensureDefaultMemory(ctx, db, projectID)
		if err != nil {
			return nil, err
		}
	}
	if len(writable) == 0 {
		return nil, nil
	}
	rows, err := db.Query(ctx, `select id::text from memories where id = any($1::uuid[]) and source = 'native' and status = 'active'`, writable)
	if err != nil {
		return nil, err
	}
	usable, err := collectStrings(rows)
	if err != nil {
		return nil, err
	}
	set := stringSet(usable)
	out := make([]string, 0, len(usable))
	for _, id := range writable {
		if _, ok := set[id]; ok {
			out = append(out, id)
		}
	}
	return out, nil
}

// writableMemoryIDs lists the project's writable attachments in search order, without the memories
// that take nothing from projects by themselves
// (listWritableProjectMemoryIds).
func writableMemoryIDs(ctx context.Context, db DB, projectID string) ([]string, error) {
	rows, err := db.Query(ctx, `
		select pm.memory_id::text
		from project_memories pm
		join memories m on m.id = pm.memory_id
		where pm.project_id = $1 and pm.writable and m.auto_add_from_projects
		order by pm.priority, pm.created_at`, projectID)
	if err != nil {
		return nil, err
	}
	return collectStrings(rows)
}

// ensureDefaultMemory gives a native project with no memory its own writable one and returns the
// project's attached memories (ensureDefaultNativeProjectMemoryForProject). The project row is
// locked so two jobs do not both create one.
func ensureDefaultMemory(ctx context.Context, db TxDB, projectID string) ([]string, error) {
	var ids []string
	err := pgx.BeginFunc(ctx, db, func(tx pgx.Tx) error {
		var (
			organizationID, name, source string
			createdBy                    *string
		)
		err := tx.QueryRow(ctx, `
			select organization_id::text, name, source::text, created_by_user_id::text
			from projects where id = $1 for update`, projectID).Scan(&organizationID, &name, &source, &createdBy)
		if errors.Is(err, pgx.ErrNoRows) {
			ids = nil
			return nil
		}
		if err != nil {
			return err
		}
		attached, err := AttachedMemoryIDs(ctx, tx, projectID)
		if err != nil {
			return err
		}
		if source != "native" || len(attached) > 0 {
			ids = attached
			return nil
		}
		var memoryID string
		if err := tx.QueryRow(ctx, `
			insert into memories (organization_id, created_by_user_id, name, description, source)
			values ($1, $2, $3, '', 'native') returning id::text`,
			organizationID, createdBy, nativeproject.DefaultMemoryName(name)).Scan(&memoryID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			insert into project_memories (organization_id, project_id, memory_id, priority, writable)
			values ($1, $2, $3, 0, true)`, organizationID, projectID, memoryID); err != nil {
			return err
		}
		ids = []string{memoryID}
		return nil
	})
	return ids, err
}
