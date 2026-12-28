package projecttm

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/jackc/pgx/v5"
)

// KeyText is one string's key and translated text.
type KeyText struct {
	Key  string
	Text string
}

// PersistInput is one batch of a language's finished strings to save into the project.
type PersistInput struct {
	OrganizationID string
	ProjectID      string
	JobID          string
	SourcePath     string
	TargetLocale   string
	// Targets are the finished strings, in file order.
	Targets []KeyText
	// ApprovedKeys are saved as approved: exact or in-context memory matches the project
	// confirms. LockKeys are approved keys also locked. MemoryKeys hold the memory's text and
	// are saved with the memory origin.
	ApprovedKeys []string
	LockKeys     []string
	MemoryKeys   []string
}

// PersistResult is what a project save did.
type PersistResult struct {
	// FileFound is false when the job's file is not in the project: nothing was saved.
	FileFound bool
	// MatchedKeyCount is how many of the strings matched a key of the file.
	MatchedKeyCount int
	// SavedCount is how many translations were added or changed.
	SavedCount int
	// LockedCount is how many approved translations were locked.
	LockedCount int
	// UnsavedKeys are the strings whose text the project did not take from the job, in the order
	// they were given: the key is missing or hidden, or the project keeps someone else's text. A
	// string an earlier delivery of the job saved is not one of them, nor is one that already held
	// the job's answer. Empty when FileFound is false.
	UnsavedKeys []string
}

type fileKey struct {
	id     string
	key    string
	hidden bool
}

type translationWrite struct {
	keyID  string
	text   string
	status string
	origin string
}

// translationSnapshot is a project_translations row as a revision copies it.
type translationSnapshot struct {
	id          string
	keyID       string
	text        string
	status      string
	provenance  string
	origin      string
	sourceJobID *string
	updatedAt   time.Time
}

// segmentChange is a string a job write added or changed.
type segmentChange struct {
	change    string
	segmentID string
}

// PersistProjectTranslations saves a batch of a file job's finished strings into the project's
// translations (persistFileJobTranslations). Strings for keys missing from the file, hidden
// keys and blank texts are skipped. An approved translation keeps its text; a segment someone
// locked keeps its text, and so does one changed after the job started (changedSinceJobStarted).
// A translation that already reads as the job would save it is not written (alreadySaved).
// Each batch of WriteBatchSize runs in its own transaction that tags the
// Harmonia change log, locks the keys and records revisions; after it commits, the agent's
// activity is recorded per string. Approved keys in LockKeys are then locked.
func PersistProjectTranslations(ctx context.Context, db TxDB, in PersistInput) (result PersistResult, err error) {
	fileID, found, err := ResolveJobSourceFileID(ctx, db, in.OrganizationID, in.ProjectID, in.JobID, in.SourcePath)
	if err != nil || !found {
		return result, err
	}
	result.FileFound = true
	if len(in.Targets) == 0 {
		return result, nil
	}
	keys, err := fileKeys(ctx, db, in.ProjectID, fileID, in.Targets)
	if err != nil {
		return result, err
	}
	result.MatchedKeyCount = len(keys)

	writes := plannedWrites(keys, in)
	keptKeyIDs := map[string]struct{}{}
	defer func() { result.UnsavedKeys = unsavedKeys(in.Targets, keys, keptKeyIDs) }()
	if len(writes) == 0 {
		return result, nil
	}
	lockedKeyIDs := map[string]struct{}{}
	operationID := "job:" + in.JobID
	for _, batch := range chunk(writes, WriteBatchSize) {
		var (
			changes []segmentChange
			written []translationWrite
		)
		err := pgx.BeginFunc(ctx, db, func(tx pgx.Tx) error {
			var err error
			changes, written, err = writeBatch(ctx, tx, in, operationID, batch, lockedKeyIDs, keptKeyIDs)
			return err
		})
		if err != nil {
			return result, err
		}
		result.SavedCount += len(changes)
		approvedKeyIDs := map[string]struct{}{}
		for _, write := range written {
			if write.status == "approved" {
				approvedKeyIDs[write.keyID] = struct{}{}
			}
		}
		for _, nextStatus := range []string{"needs_review", "approved"} {
			segments := []segmentChange{}
			for _, change := range changes {
				_, approved := approvedKeyIDs[change.segmentID]
				if approved == (nextStatus == "approved") {
					segments = append(segments, change)
				}
			}
			recordAgentTranslationActivities(ctx, db, agentActivityInput{
				organizationID: in.OrganizationID,
				projectID:      in.ProjectID,
				jobID:          in.JobID,
				sourcePath:     in.SourcePath,
				targetLocale:   in.TargetLocale,
				nextStatus:     nextStatus,
				segments:       segments,
			})
		}
	}

	approved := stringSet(in.ApprovedKeys)
	lockKeys := map[string]struct{}{}
	for _, key := range in.LockKeys {
		if _, ok := approved[key]; ok {
			lockKeys[key] = struct{}{}
		}
	}
	lockKeyIDs := []string{}
	for _, key := range keys {
		_, lock := lockKeys[key.key]
		_, locked := lockedKeyIDs[key.id]
		if lock && !key.hidden && !locked {
			lockKeyIDs = append(lockKeyIDs, key.id)
		}
	}
	result.LockedCount, err = lockApprovedTranslations(ctx, db, in, lockKeyIDs)
	return result, err
}

// unsavedKeys are the targets the project did not take from the job.
func unsavedKeys(targets []KeyText, keys []fileKey, keptKeyIDs map[string]struct{}) []string {
	saved := make(map[string]struct{}, len(keptKeyIDs))
	for _, key := range keys {
		if _, ok := keptKeyIDs[key.id]; ok {
			saved[key.key] = struct{}{}
		}
	}
	unsaved := []string{}
	for _, target := range targets {
		if _, ok := saved[target.Key]; !ok {
			unsaved = append(unsaved, target.Key)
		}
	}
	return unsaved
}

// fileKeys reads the file's keys among the targets.
func fileKeys(ctx context.Context, db DB, projectID, fileID string, targets []KeyText) ([]fileKey, error) {
	keys := []fileKey{}
	for _, batch := range chunk(targets, WriteBatchSize) {
		names := make([]string, len(batch))
		for i, target := range batch {
			names[i] = target.Key
		}
		rows, err := db.Query(ctx, `
			select id::text, key, is_hidden from project_translation_keys
			where project_id = $1 and repository_source_file_id = $2 and key = any($3::text[])`,
			projectID, fileID, names)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var key fileKey
			if err := rows.Scan(&key.id, &key.key, &key.hidden); err != nil {
				rows.Close()
				return nil, err
			}
			keys = append(keys, key)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}
	return keys, nil
}

// plannedWrites are the translations to save: a non-blank text for each visible key.
func plannedWrites(keys []fileKey, in PersistInput) []translationWrite {
	texts := make(map[string]string, len(in.Targets))
	for _, target := range in.Targets {
		texts[target.Key] = target.Text
	}
	approved := stringSet(in.ApprovedKeys)
	memory := stringSet(in.MemoryKeys)
	writes := make([]translationWrite, 0, len(keys))
	for _, key := range keys {
		text := texts[key.key]
		if key.hidden || strings.TrimSpace(text) == "" {
			continue
		}
		write := translationWrite{keyID: key.id, text: text, status: "needs_review", origin: "machine"}
		if _, ok := approved[key.key]; ok {
			write.status = "approved"
		}
		if _, ok := memory[key.key]; ok {
			write.origin = "memory"
		}
		writes = append(writes, write)
	}
	return writes
}

// writeBatch saves one batch inside tx (writeProjectTranslations): it tags the change log, locks
// the keys in id order (as go-svc's editor does), snapshots the translations, skips locked
// segments and unchanged translations, upserts, and records revisions. It returns the strings added
// or changed and the writes made; skipped locked keys are added to lockedKeyIDs, and keys that hold
// the job's text to keptKeyIDs.
func writeBatch(ctx context.Context, tx pgx.Tx, in PersistInput, operationID string, batch []translationWrite, lockedKeyIDs, keptKeyIDs map[string]struct{}) ([]segmentChange, []translationWrite, error) {
	if err := synctag.Tag(ctx, tx, synctag.Tags{ActorKind: synctag.Agent, OperationID: operationID}); err != nil {
		return nil, nil, err
	}
	keyIDs := make([]string, len(batch))
	for i, write := range batch {
		keyIDs[i] = write.keyID
	}
	if _, err := tx.Exec(ctx, `
		select id from project_translation_keys
		where organization_id = $1 and id = any($2::uuid[])
		order by id for no key update`, in.OrganizationID, keyIDs); err != nil {
		return nil, nil, fmt.Errorf("lock keys: %w", err)
	}
	before, err := snapshotTranslations(ctx, tx, in.OrganizationID, keyIDs, in.TargetLocale)
	if err != nil {
		return nil, nil, err
	}
	locked, err := lockedSegments(ctx, tx, in.OrganizationID, in.ProjectID, keyIDs, in.TargetLocale)
	if err != nil {
		return nil, nil, err
	}
	// A string whose source text went back to review while the job ran takes no translation of it.
	waiting, err := sourcereview.Awaiting(ctx, tx, in.ProjectID, keyIDs)
	if err != nil {
		return nil, nil, err
	}
	startedAt, err := jobStartedAt(ctx, tx, in.OrganizationID, in.JobID)
	if err != nil {
		return nil, nil, err
	}
	current := make(map[string]translationSnapshot, len(before))
	for _, row := range before {
		current[strings.ToLower(row.keyID)] = row
	}
	undone, err := undoneTranslations(ctx, tx, in.JobID, startedAt, before)
	if err != nil {
		return nil, nil, err
	}
	written := make([]translationWrite, 0, len(batch))
	for _, write := range batch {
		// Saved by an earlier delivery, and perhaps locked or reviewed since.
		if row, ok := current[strings.ToLower(write.keyID)]; ok && holdsJobText(row, in.JobID, write.text) {
			keptKeyIDs[write.keyID] = struct{}{}
		}
		if _, ok := locked[strings.ToLower(write.keyID)]; ok {
			lockedKeyIDs[write.keyID] = struct{}{}
			continue
		}
		if waiting[strings.ToLower(write.keyID)] {
			continue
		}
		// A translation someone changed after the job started keeps their text.
		if row, ok := current[strings.ToLower(write.keyID)]; ok {
			if madeAt, ok := undone[row.id]; ok {
				row.updatedAt = madeAt
			}
			if changedSinceJobStarted(row, in.JobID, startedAt) {
				continue
			}
			if row.status == "approved" {
				// It keeps its own text and job, and writing it would still log a change.
				continue
			}
			if alreadySaved(row, write) {
				keptKeyIDs[write.keyID] = struct{}{}
				continue
			}
		}
		written = append(written, write)
	}
	if len(written) == 0 {
		return nil, written, nil
	}
	saved, err := upsertTranslations(ctx, tx, in, written)
	if err != nil {
		return nil, nil, err
	}
	if err := recordRevisions(ctx, tx, in.OrganizationID, in.ProjectID, in.TargetLocale, before, saved); err != nil {
		return nil, nil, err
	}
	texts := make(map[string]string, len(written))
	for _, write := range written {
		texts[strings.ToLower(write.keyID)] = write.text
	}
	for _, row := range saved {
		if holdsJobText(row, in.JobID, texts[strings.ToLower(row.keyID)]) {
			keptKeyIDs[row.keyID] = struct{}{}
		}
	}
	return agentTranslationChanges(before, saved), written, nil
}

// holdsJobText is whether a translation is the text the job gave it. A person's review keeps it so;
// their edit does not.
func holdsJobText(row translationSnapshot, jobID, text string) bool {
	return row.provenance == "translation_job" && row.sourceJobID != nil &&
		strings.EqualFold(*row.sourceJobID, jobID) && row.text == text
}

// alreadySaved is whether a translation reads as the job would save it, so that writing it would
// only change its job and date. It keeps those of the job that last changed it. One whose job was
// deleted is written, to name a job again. alreadySaved in the web app follows the same rule.
func alreadySaved(row translationSnapshot, write translationWrite) bool {
	return row.text == write.text && row.status == write.status && row.origin == write.origin &&
		row.provenance == "translation_job" && row.sourceJobID != nil
}

// jobStartedAt is when the job started: its row's created_at. It is the zero time when the job
// row is gone, and then nothing counts as changed since.
func jobStartedAt(ctx context.Context, tx pgx.Tx, organizationID, jobID string) (time.Time, error) {
	var startedAt time.Time
	err := tx.QueryRow(ctx, `select created_at from jobs where id = $1 and organization_id = $2`,
		jobID, organizationID).Scan(&startedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return time.Time{}, nil
	}
	if err != nil {
		return time.Time{}, fmt.Errorf("read job start: %w", err)
	}
	return startedAt, nil
}

// changedSinceJobStarted is whether a translation changed after the job started, by anyone but
// the job itself (changedSinceJobStarted in the web app): a person's save, a review, an import
// or another job. The job's own earlier write, from a retried batch, does not count while it is as
// the job left it: the job's text, still needs_review. A person's edit on top of it sets another
// provenance, and a review (reject, or a move to draft) another status, though both keep
// source_job_id.
func changedSinceJobStarted(row translationSnapshot, jobID string, startedAt time.Time) bool {
	if startedAt.IsZero() {
		return false
	}
	writtenByJob := row.provenance == "translation_job" && row.status == "needs_review" &&
		row.sourceJobID != nil && strings.EqualFold(*row.sourceJobID, jobID)
	return !writtenByJob && row.updatedAt.After(startedAt)
}

// undoneTranslations are the translations that hold what an undo of this job put back, with the time
// that version was made: the zero time when there was none before the job. The undo itself is no
// change to keep, so that a retry of the job can translate the string again, but a person's edit
// from between two runs of the job still is (dateUndoneTranslations in the web app).
func undoneTranslations(ctx context.Context, tx pgx.Tx, jobID string, startedAt time.Time, before map[string]translationSnapshot) (map[string]time.Time, error) {
	ids := []string{}
	for _, row := range before {
		if changedSinceJobStarted(row, jobID, startedAt) {
			ids = append(ids, row.id)
		}
	}
	undone := map[string]time.Time{}
	if len(ids) == 0 {
		return undone, nil
	}
	rows, err := tx.Query(ctx, `
		with revisions as (
			select translation_id, created_at, operation_id is not distinct from $2 as by_job,
				coalesce(operation_id like 'undo:%' and lag(operation_id) over history = $2, false) as undoes_job,
				row_number() over (partition by translation_id order by created_at desc, id desc) = 1 as latest
			from project_translation_revisions
			where translation_id = any($1::uuid[])
			window history as (partition by translation_id order by created_at, id)
		)
		select translation_id::text, max(created_at) filter (where not by_job and not undoes_job)
		from revisions
		group by translation_id
		having bool_or(latest and undoes_job)`, ids, "job:"+jobID)
	if err != nil {
		return nil, fmt.Errorf("read undone translations: %w", err)
	}
	var id string
	var madeAt *time.Time
	if _, err := pgx.ForEachRow(rows, []any{&id, &madeAt}, func() error {
		undone[id] = time.Time{}
		if madeAt != nil {
			undone[id] = *madeAt
		}
		return nil
	}); err != nil {
		return nil, fmt.Errorf("read undone translations: %w", err)
	}
	return undone, nil
}

func snapshotTranslations(ctx context.Context, tx pgx.Tx, organizationID string, keyIDs []string, locale string) (map[string]translationSnapshot, error) {
	rows, err := tx.Query(ctx, `
		select id::text, translation_key_id::text, text, status::text, provenance::text, origin::text,
			source_job_id, updated_at
		from project_translations
		where organization_id = $1 and translation_key_id = any($2::uuid[]) and target_locale = $3`,
		organizationID, keyIDs, locale)
	if err != nil {
		return nil, fmt.Errorf("snapshot translations: %w", err)
	}
	defer rows.Close()
	snapshots := map[string]translationSnapshot{}
	for rows.Next() {
		var row translationSnapshot
		if err := rows.Scan(&row.id, &row.keyID, &row.text, &row.status, &row.provenance, &row.origin, &row.sourceJobID, &row.updatedAt); err != nil {
			return nil, err
		}
		snapshots[row.id] = row
	}
	return snapshots, rows.Err()
}

// lockedSegments are the keys locked in the language, by lowercase key id (listLockedSegments).
func lockedSegments(ctx context.Context, tx pgx.Tx, organizationID, projectID string, keyIDs []string, locale string) (map[string]struct{}, error) {
	rows, err := tx.Query(ctx, `
		select external_string_id from project_cat_segment_locks
		where organization_id = $1 and project_id = $2 and external_string_id = any($3::text[])
			and target_locale = $4`, organizationID, projectID, keyIDs, locale)
	if err != nil {
		return nil, fmt.Errorf("read segment locks: %w", err)
	}
	ids, err := collectStrings(rows)
	if err != nil {
		return nil, err
	}
	locked := make(map[string]struct{}, len(ids))
	for _, id := range ids {
		locked[strings.ToLower(id)] = struct{}{}
	}
	return locked, nil
}

// upsertTranslations saves the writes as the job's. An approved translation keeps its text,
// status, provenance, origin, job, reviewer and time.
func upsertTranslations(ctx context.Context, tx pgx.Tx, in PersistInput, writes []translationWrite) ([]translationSnapshot, error) {
	n := len(writes)
	keyIDs, texts, statuses, origins := make([]string, n), make([]string, n), make([]string, n), make([]string, n)
	for i, write := range writes {
		keyIDs[i], texts[i], statuses[i], origins[i] = write.keyID, write.text, write.status, write.origin
	}
	rows, err := tx.Query(ctx, `
		insert into project_translations (
			organization_id, project_id, translation_key_id, target_locale, text, status, provenance,
			origin, source_job_id, reviewed_at
		)
		select $1, $2, w.key_id, $3, w.text, w.status::project_translation_status, 'translation_job',
			w.origin::project_translation_origin, $4,
			case when w.status = 'approved' then $5::timestamptz end
		from unnest($6::uuid[], $7::text[], $8::text[], $9::text[]) as w(key_id, text, status, origin)
		on conflict (translation_key_id, target_locale) do update set
			text = case when project_translations.status = 'approved' then project_translations.text else excluded.text end,
			status = case when project_translations.status = 'approved' then project_translations.status else excluded.status end,
			provenance = case when project_translations.status = 'approved' then project_translations.provenance else excluded.provenance end,
			origin = case when project_translations.status = 'approved' then project_translations.origin else excluded.origin end,
			source_job_id = case when project_translations.status = 'approved' then project_translations.source_job_id else excluded.source_job_id end,
			reviewed_at = case when project_translations.status = 'approved' then project_translations.reviewed_at else excluded.reviewed_at end,
			reviewed_by_user_id = case when project_translations.status = 'approved' then project_translations.reviewed_by_user_id else null end,
			updated_at = case when project_translations.status = 'approved' then project_translations.updated_at else now() end
		returning id::text, translation_key_id::text, text, status::text, provenance::text, origin::text, source_job_id`,
		in.OrganizationID, in.ProjectID, in.TargetLocale, in.JobID, time.Now().UTC(), keyIDs, texts, statuses, origins)
	if err != nil {
		return nil, fmt.Errorf("save translations: %w", err)
	}
	defer rows.Close()
	saved := make([]translationSnapshot, 0, n)
	for rows.Next() {
		var row translationSnapshot
		if err := rows.Scan(&row.id, &row.keyID, &row.text, &row.status, &row.provenance, &row.origin, &row.sourceJobID); err != nil {
			return nil, err
		}
		saved = append(saved, row)
	}
	return saved, rows.Err()
}

// agentTranslationChanges are the strings the write added or changed, by key id. Approved
// translations the job left alone, and rewrites to the same text and status, are not changes.
func agentTranslationChanges(before map[string]translationSnapshot, saved []translationSnapshot) []segmentChange {
	changes := []segmentChange{}
	for _, row := range saved {
		previous, ok := before[row.id]
		switch {
		case !ok:
			changes = append(changes, segmentChange{change: "added", segmentID: row.keyID})
		case previous.text != row.text || previous.status != row.status:
			changes = append(changes, segmentChange{change: "updated", segmentID: row.keyID})
		}
	}
	return changes
}

// revisionActorKind is the actor a revision records for a translation's provenance
// (revisionActorForProvenance).
func revisionActorKind(provenance string) string {
	switch provenance {
	case "agent":
		return "agent"
	case "manual":
		return "user"
	default:
		return "system"
	}
}

// recordRevisions appends a revision for each saved translation whose text or status changed.
// The first time a translation with no history changes, its earlier state is kept as a baseline
// revision with no operation, so the write can be undone (recordProjectTranslationRevisions).
func recordRevisions(ctx context.Context, tx pgx.Tx, organizationID, projectID, locale string, before map[string]translationSnapshot, saved []translationSnapshot) error {
	changed := []translationSnapshot{}
	existingIDs := []string{}
	for _, row := range saved {
		previous, ok := before[row.id]
		if ok && previous.text == row.text && previous.status == row.status {
			continue
		}
		changed = append(changed, row)
		if ok {
			existingIDs = append(existingIDs, row.id)
		}
	}
	if len(changed) == 0 {
		return nil
	}
	if len(existingIDs) > 0 {
		rows, err := tx.Query(ctx, `select distinct translation_id::text from project_translation_revisions where translation_id = any($1::uuid[])`, existingIDs)
		if err != nil {
			return fmt.Errorf("read revision history: %w", err)
		}
		withHistory, err := collectStrings(rows)
		if err != nil {
			return err
		}
		hasHistory := stringSet(withHistory)
		baselines := []translationSnapshot{}
		for _, id := range existingIDs {
			if _, ok := hasHistory[id]; !ok {
				baselines = append(baselines, before[id])
			}
		}
		if len(baselines) > 0 {
			if err := insertRevisions(ctx, tx, organizationID, projectID, locale, baselines, true); err != nil {
				return fmt.Errorf("record baseline revisions: %w", err)
			}
		}
	}
	if err := insertRevisions(ctx, tx, organizationID, projectID, locale, changed, false); err != nil {
		return fmt.Errorf("record revisions: %w", err)
	}
	return nil
}

// insertRevisions writes revisions of rows. A baseline is dated when its translation was last
// written and belongs to no operation; any other revision is dated now and belongs to the job
// that wrote it.
func insertRevisions(ctx context.Context, tx pgx.Tx, organizationID, projectID, locale string, rows []translationSnapshot, baseline bool) error {
	n := len(rows)
	ids, keyIDs, texts, statuses, provenances, origins, actors := make([]string, n), make([]string, n), make([]string, n), make([]string, n), make([]string, n), make([]string, n), make([]string, n)
	jobIDs, operationIDs := make([]*string, n), make([]*string, n)
	createdAts := make([]*time.Time, n)
	for i, row := range rows {
		ids[i], keyIDs[i], texts[i], statuses[i] = row.id, row.keyID, row.text, row.status
		provenances[i], origins[i], actors[i], jobIDs[i] = row.provenance, row.origin, revisionActorKind(row.provenance), row.sourceJobID
		if baseline {
			updatedAt := row.updatedAt
			createdAts[i] = &updatedAt
			continue
		}
		if row.provenance == "translation_job" && row.sourceJobID != nil && *row.sourceJobID != "" {
			operationID := "job:" + *row.sourceJobID
			operationIDs[i] = &operationID
		}
	}
	_, err := tx.Exec(ctx, `
		insert into project_translation_revisions (
			organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
			provenance, origin, source_job_id, actor_kind, actor_user_id, operation_id, created_at
		)
		select $1, $2, r.id, r.key_id, $3, r.text, r.status::project_translation_status,
			r.provenance::project_translation_provenance, r.origin::project_translation_origin,
			r.source_job_id, r.actor_kind, null, r.operation_id, coalesce(r.created_at, clock_timestamp())
		from unnest($4::uuid[], $5::uuid[], $6::text[], $7::text[], $8::text[], $9::text[], $10::text[],
			$11::text[], $12::text[], $13::timestamptz[])
			with ordinality as r(id, key_id, text, status, provenance, origin, source_job_id, actor_kind,
				operation_id, created_at, position)
		order by r.position`,
		organizationID, projectID, locale, ids, keyIDs, texts, statuses, provenances, origins, jobIDs, actors,
		operationIDs, createdAts)
	return err
}

// lockApprovedTranslations locks the translations the job confirmed from an exact memory match, so
// they skip post-editing. Only translations this job approved are locked: one a person approved
// before stays theirs to lock. Each batch is its own transaction, tagged as the system's write.
func lockApprovedTranslations(ctx context.Context, db TxDB, in PersistInput, keyIDs []string) (int, error) {
	locked := 0
	for _, batch := range chunk(keyIDs, WriteBatchSize) {
		rows, err := db.Query(ctx, `
			select translation_key_id::text from project_translations
			where organization_id = $1 and project_id = $2 and target_locale = $3 and status = 'approved'
				and source_job_id = $4 and translation_key_id = any($5::uuid[])`,
			in.OrganizationID, in.ProjectID, in.TargetLocale, in.JobID, batch)
		if err != nil {
			return locked, err
		}
		approved, err := collectStrings(rows)
		if err != nil {
			return locked, err
		}
		if len(approved) == 0 {
			continue
		}
		tags := synctag.Tags{ActorKind: synctag.System, OperationID: "job:" + in.JobID}
		err = synctag.InTx(ctx, db, tags, func(tx pgx.Tx) error {
			tag, err := tx.Exec(ctx, `
				insert into project_cat_segment_locks (organization_id, project_id, target_locale, external_string_id, locked_by_user_id)
				select $1, $2, $3, id, null from unnest($4::text[]) as id
				on conflict do nothing`,
				in.OrganizationID, in.ProjectID, in.TargetLocale, approved)
			locked += int(tag.RowsAffected())
			return err
		})
		if err != nil {
			return locked, err
		}
	}
	return locked, nil
}
