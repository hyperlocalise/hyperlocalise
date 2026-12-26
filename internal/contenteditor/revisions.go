package contenteditor

import (
	"context"
	"errors"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/translationorigin"
	"github.com/jackc/pgx/v5"
)

const MaxOperationIDLength = 200

// TranslationSnapshot is a project_translations row as it was before a write.
type TranslationSnapshot struct {
	ID, Text, Status, Provenance, origin string
	sourceJobID                          *string
	updatedAt                            time.Time
	// version is the row's sync version (bumped by the database on every update).
	version int64
}

const snapshotColumns = `id, text, status::text, provenance::text, origin::text, source_job_id, updated_at, version`

func (snapshot *TranslationSnapshot) fields() []any {
	return []any{
		&snapshot.ID, &snapshot.Text, &snapshot.Status, &snapshot.Provenance, &snapshot.origin, &snapshot.sourceJobID,
		&snapshot.updatedAt, &snapshot.version,
	}
}

// LockTranslation locks and reads the translation a write is about to change. It
// returns nil when the string has no translation in the locale yet.
//
// The key row is locked first, because a translation that does not exist yet has no row to
// lock. The web app's writers (lockProjectTranslationKeys) take the same lock, so every write
// to a key, its snapshot and its revision run one at a time.
func LockTranslation(ctx context.Context, db DB, organizationID, keyID, targetLocale string) (*TranslationSnapshot, error) {
	if _, err := db.Exec(ctx, `
        select 1 from project_translation_keys
        where organization_id=$1 and id=$2
        for no key update`,
		organizationID, keyID,
	); err != nil {
		return nil, err
	}
	var snapshot TranslationSnapshot
	err := db.QueryRow(ctx, `
        select `+snapshotColumns+`
        from project_translations
        where organization_id=$1 and translation_key_id=$2 and target_locale=$3
        for update`,
		organizationID, keyID, targetLocale,
	).Scan(snapshot.fields()...)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &snapshot, nil
}

type RevisionWrite struct {
	TranslationID          string
	Before                 *TranslationSnapshot
	AfterText, AfterStatus string
	ActorUserID            string
	OperationID            string
	RestoredFromRevisionID string
	// QaCheck is the encoded RevisionQaCheck for the written text, or nil when it was not checked.
	QaCheck []byte
}

// RecordRevision appends the translation's current state to its history. The first
// change to a translation with no history also keeps its earlier state as a baseline, so the
// change can be undone. It returns "" when the write left text and status unchanged.
func RecordRevision(ctx context.Context, db DB, organizationID string, write RevisionWrite) (string, error) {
	if write.isUnchanged() {
		return "", nil
	}
	if write.Before != nil {
		if _, err := db.Exec(ctx, baselineRevisionSQL, write.baselineArgs(organizationID)...); err != nil {
			return "", err
		}
	}
	var revisionID string
	err := db.QueryRow(ctx, revisionSQL, write.args(organizationID)...).Scan(&revisionID)
	return revisionID, err
}

func (write RevisionWrite) isUnchanged() bool {
	before := write.Before
	return before != nil && before.Text == write.AfterText && before.Status == write.AfterStatus
}

const baselineRevisionSQL = `
            insert into project_translation_revisions (
                organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
                provenance, origin, source_job_id, actor_kind, created_at
            )
            select t.organization_id, t.project_id, t.id, t.translation_key_id, t.target_locale, $3::text,
                $4::text::project_translation_status, $5::text::project_translation_provenance,
                $8::text::project_translation_origin, $6::text,
                case $5::text when 'agent' then 'agent' when 'manual' then 'user' else 'system' end,
                $7::timestamptz
            from project_translations t
            where t.id=$1 and t.organization_id=$2
                and not exists (select 1 from project_translation_revisions r where r.translation_id=$1)`

func (write RevisionWrite) baselineArgs(organizationID string) []any {
	before := write.Before
	return []any{
		write.TranslationID, organizationID, before.Text, before.Status, before.Provenance, before.sourceJobID, before.updatedAt, before.origin,
	}
}

const revisionSQL = `
        insert into project_translation_revisions (
            organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
            provenance, origin, source_job_id, actor_kind, actor_user_id, operation_id, restored_from_revision_id, created_at,
            qa_check
        )
        select t.organization_id, t.project_id, t.id, t.translation_key_id, t.target_locale, t.text, t.status,
            t.provenance, t.origin, t.source_job_id, 'user', $3::uuid, nullif($4::text, ''), nullif($5::text, '')::uuid,
            clock_timestamp(), $6::jsonb
        from project_translations t
        where t.id=$1 and t.organization_id=$2
        returning id`

func (write RevisionWrite) args(organizationID string) []any {
	return []any{
		write.TranslationID, organizationID, write.ActorUserID, write.OperationID, write.RestoredFromRevisionID, write.QaCheck,
	}
}

// originPrevious is the snapshot as the origin rule reads it, nil when there is no translation.
func (snapshot *TranslationSnapshot) originPrevious() *translationorigin.Previous {
	if snapshot == nil {
		return nil
	}
	return &translationorigin.Previous{Origin: snapshot.origin, Text: snapshot.Text}
}
