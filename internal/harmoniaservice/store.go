package harmoniaservice

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// Store reads a Harmonia scope, one file on one branch in one target locale, from the
// editor's tables: the file's keys, and their translations, comments and segment locks in the
// locale. A scope with key ids has only those keys of the file, and what belongs to them. A native project's segment lock names its key by id (external_string_id).
type Store struct {
	Pool contenteditor.Pool
}

// The scope's keys, aliased k. Parameters: $1 organization, $2 project, $3 file, $4 branch.
const scopeKeysSQL = `k.organization_id = $1 and k.project_id = $2
    and k.repository_source_file_id = $3::uuid and k.branch_name = $4`

const (
	translationColumns = `t.id::text, t.translation_key_id::text, t.target_locale, t.text, t.status::text,
    t.origin::text, t.version, coalesce(t.reviewed_by_user_id::text, ''), t.reviewed_at, t.updated_at,
    coalesce(t.source_outdated, false)`
	commentColumns = `c.id::text, c.translation_key_id::text, c.target_locale, c.type::text, c.text,
    coalesce(c.author_user_id::text, ''), coalesce(c.parent_id::text, ''), c.mentioned_user_ids,
    coalesce(c.issue_type, ''), c.resolved_at, coalesce(c.resolved_by_user_id::text, ''), c.version,
    c.created_at, c.updated_at, coalesce(c.status, ''), au.first_name, au.last_name, ru.first_name, ru.last_name,
    exists (select 1 from issue_sheet_issues i where i.linked_comment_id = c.id), c.edited_at`
	lockColumns = `l.id::text, k.id::text, l.target_locale, coalesce(l.locked_by_user_id::text, ''),
    l.version, l.created_at`
)

// keyColumns also reads $5, the scope's locale.
var keyColumns = `k.id::text, k.project_id, k.branch_name, coalesce(k.repository_source_file_id::text, ''),
    k.key, k.source_text, coalesce(k.context, ''), coalesce(k.max_length, 0), k.tags, k.is_hidden,
    k.version, k.updated_at, coalesce(k.design_url, ''), coalesce(k.position, 0), coalesce(k.type, ''),
    case when k.metadata->>'contentKind' in ('image_url', 'video_url') then k.metadata->>'contentKind' else '' end,
    k.inline_tags, coalesce(k.plural_category, ''),
    coalesce(k.plural_target_only and not plural_category_used(k.plural_category, $5::text), false),
    k.hidden_by_sync_at is not null or trim(k.source_text) = ':::' or trim(k.source_text) like ':::callout%',
    ` + sourcereview.AwaitsSQL("k")

// scopeQueries read each entity of a scope. $5 is the locale; the change reader adds
// $6, the ids it wants.
var scopeQueries = []struct {
	kind harmoniafeed.EntityKind
	sql  string
}{
	{harmoniafeed.KindTranslationKey, `select ` + keyColumns + `
        from project_translation_keys k
        where ` + scopeKeysSQL + ` and $5::text is not null`},
	{harmoniafeed.KindTranslation, `select ` + translationColumns + `
        from project_translations t
        join project_translation_keys k on k.id = t.translation_key_id
        where ` + scopeKeysSQL + ` and t.target_locale = $5`},
	{harmoniafeed.KindTranslationComment, `select ` + commentColumns + `
        from project_translation_comments c
        join project_translation_keys k on k.id = c.translation_key_id
        left join users au on au.id = c.author_user_id
        left join users ru on ru.id = c.resolved_by_user_id
        where ` + scopeKeysSQL + ` and c.target_locale = $5`},
	{harmoniafeed.KindSegmentLock, `select ` + lockColumns + `
        from project_cat_segment_locks l
        join project_translation_keys k on k.id::text = l.external_string_id
        where ` + scopeKeysSQL + ` and l.organization_id = $1 and l.project_id = $2
            and l.target_locale = $5`},
}

// iDColumn is the row id each scope query filters on when reading changes.
var iDColumn = map[harmoniafeed.EntityKind]string{
	harmoniafeed.KindTranslationKey:     "k.id",
	harmoniafeed.KindTranslation:        "t.id",
	harmoniafeed.KindTranslationComment: "c.id",
	harmoniafeed.KindSegmentLock:        "l.id",
}

func scopeArgs(scope *harmoniav1.Scope) []any {
	return []any{scope.GetOrganizationId(), scope.GetProjectId(), scope.GetFileId(), scope.GetBranch(), scope.GetLocale()}
}

// onlyScopeKeys narrows a scope query to the scope's key ids, when it has any.
func onlyScopeKeys(scope *harmoniav1.Scope, sql string, args []any) (string, []any) {
	ids := scope.GetKeyIds()
	if len(ids) == 0 {
		return sql, args
	}
	return fmt.Sprintf("%s and k.id = any($%d::uuid[])", sql, len(args)+1), append(slices.Clip(args), ids)
}

// beginSnapshot starts the transaction a snapshot is read in. The rows and the cursor come from one
// database snapshot, so the feed continues exactly where the rows end (harmoniafeed.Feed.Subscribe).
func beginSnapshot(ctx context.Context, pool contenteditor.Pool) (pgx.Tx, string, error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return nil, "", err
	}
	var cursor string
	_, err = tx.Exec(ctx, `set transaction isolation level repeatable read, read only`)
	if err == nil {
		err = tx.QueryRow(ctx, `select pg_current_snapshot()::text`).Scan(&cursor)
	}
	if err != nil {
		_ = tx.Rollback(context.WithoutCancel(ctx))
		return nil, "", err
	}
	return tx, cursor, nil
}

func (s Store) Snapshot(ctx context.Context, scope *harmoniav1.Scope, pageSize int, emit func([]*harmoniav1.Record) error) (string, error) {
	tx, cursor, err := beginSnapshot(ctx, s.Pool)
	if err != nil {
		return "", err
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	page := make([]*harmoniav1.Record, 0, pageSize)
	for _, query := range scopeQueries {
		sql, args := onlyScopeKeys(scope, query.sql, scopeArgs(scope))
		if query.kind == harmoniafeed.KindTranslationKey {
			// The editor's file order, which idx_project_translation_keys_file_position serves.
			sql += ` order by k.position, k.key, k.id`
		}
		err := scanHarmoniaRecords(ctx, tx, query.kind, sql, args, func(record *harmoniav1.Record, _ int64) error {
			page = append(page, record)
			if len(page) < pageSize {
				return nil
			}
			full := page
			page = make([]*harmoniav1.Record, 0, pageSize)
			return emit(full)
		})
		if err != nil {
			return "", err
		}
	}
	if len(page) > 0 {
		if err := emit(page); err != nil {
			return "", err
		}
	}
	return cursor, tx.Commit(ctx)
}

// Changes reads the rows the changes name, as they are now. A row is sent only at the version
// its change wrote: a newer version has its own change in a later batch, so each transaction's
// rows still arrive together and in order. Rows outside the scope are dropped.
func (s Store) Changes(ctx context.Context, scope *harmoniav1.Scope, changes []harmoniafeed.Change) ([]*harmoniav1.Change, error) {
	ids := map[harmoniafeed.EntityKind][]string{}
	var tombstoneKeys []string
	for _, c := range changes {
		switch {
		case !c.Deleted:
			ids[c.Kind] = append(ids[c.Kind], c.EntityID)
		case c.KeyID != "" && c.Kind != harmoniafeed.KindTranslationKey:
			tombstoneKeys = append(tombstoneKeys, c.KeyID)
		}
	}

	type row struct {
		record  *harmoniav1.Record
		version int64
	}
	rows := map[string]row{}
	for _, query := range scopeQueries {
		wanted := ids[query.kind]
		if len(wanted) == 0 {
			continue
		}
		sql, args := onlyScopeKeys(scope, query.sql+` and `+iDColumn[query.kind]+` = any($6::uuid[])`, append(scopeArgs(scope), wanted))
		err := scanHarmoniaRecords(ctx, s.Pool, query.kind, sql, args, func(record *harmoniav1.Record, version int64) error {
			rows[string(query.kind)+":"+recordID(record)] = row{record: record, version: version}
			return nil
		})
		if err != nil {
			return nil, err
		}
	}

	// A deleted translation or comment belongs to the scope when its key is in the file, or when
	// its key is gone too: the key's own tombstone, routed by branch, says which file it was in
	// only to a client that held it.
	keyInScope := map[string]bool{}
	if len(tombstoneKeys) > 0 {
		result, err := s.Pool.Query(ctx, `
            select k.id::text, (`+scopeKeysSQL+`)
            from project_translation_keys k
            where k.id = any($5::uuid[])`,
			scope.GetOrganizationId(), scope.GetProjectId(), scope.GetFileId(), scope.GetBranch(), tombstoneKeys)
		if err != nil {
			return nil, err
		}
		for result.Next() {
			var id string
			var inScope bool
			if err := result.Scan(&id, &inScope); err != nil {
				result.Close()
				return nil, err
			}
			keyInScope[id] = inScope
		}
		result.Close()
		if err := result.Err(); err != nil {
			return nil, err
		}
	}

	var out []*harmoniav1.Change
	for _, c := range changes {
		var change *harmoniav1.Change
		if c.Deleted {
			if inScope, exists := keyInScope[c.KeyID]; exists && !inScope {
				continue
			}
			change = &harmoniav1.Change{Change: &harmoniav1.Change_Tombstone{Tombstone: &harmoniav1.Tombstone{
				Kind:   entityKind(c.Kind),
				Id:     c.EntityID,
				Branch: c.Branch,
				KeyId:  c.KeyID,
			}}}
		} else {
			current, ok := rows[string(c.Kind)+":"+c.EntityID]
			if !ok || current.version != c.Version {
				continue
			}
			change = &harmoniav1.Change{Change: &harmoniav1.Change_Upsert{Upsert: current.record}}
		}
		change.MutationId = c.OperationID
		change.Attribution = attribution(c.Actor)
		out = append(out, change)
	}
	return out, nil
}

func scanHarmoniaRecords(ctx context.Context, db contenteditor.DB, kind harmoniafeed.EntityKind, sql string, args []any, each func(*harmoniav1.Record, int64) error) error {
	rows, err := db.Query(ctx, sql, args...)
	if err != nil {
		return fmt.Errorf("read %s: %w", kind, err)
	}
	defer rows.Close()
	for rows.Next() {
		record, version, err := scanHarmoniaRecord(kind, rows)
		if err != nil {
			return fmt.Errorf("scan %s: %w", kind, err)
		}
		if err := each(record, version); err != nil {
			return err
		}
	}
	return rows.Err()
}

func scanHarmoniaRecord(kind harmoniafeed.EntityKind, rows pgx.Rows) (*harmoniav1.Record, int64, error) {
	switch kind {
	case harmoniafeed.KindTranslationKey:
		var key harmoniav1.Key
		var maxLength int32
		var updatedAt time.Time
		if err := rows.Scan(&key.Id, &key.ProjectId, &key.Branch, &key.FileId, &key.Name, &key.SourceText,
			&key.Context, &maxLength, &key.Tags, &key.Hidden, &key.Version, &updatedAt, &key.DesignUrl,
			&key.Position, &key.Type, &key.ContentKind, &key.InlineTags, &key.PluralCategory, &key.UnusedPluralForm, &key.Unlisted,
			&key.SourceReviewPending); err != nil {
			return nil, 0, err
		}
		key.MaxLength = maxLength
		key.UpdatedAt = timestamppb.New(updatedAt)
		return &harmoniav1.Record{Entity: &harmoniav1.Record_Key{Key: &key}}, key.Version, nil
	case harmoniafeed.KindTranslation:
		var translation harmoniav1.Translation
		var status, origin string
		var reviewedAt *time.Time
		var updatedAt time.Time
		if err := rows.Scan(&translation.Id, &translation.KeyId, &translation.Locale, &translation.Text, &status,
			&origin, &translation.Version, &translation.ReviewedByUserId, &reviewedAt, &updatedAt,
			&translation.SourceOutdated); err != nil {
			return nil, 0, err
		}
		translation.Status = translationStatus(status)
		translation.Origin = translationOrigin(origin)
		translation.ReviewedAt = optionalTimestamp(reviewedAt)
		translation.UpdatedAt = timestamppb.New(updatedAt)
		return &harmoniav1.Record{Entity: &harmoniav1.Record_Translation{Translation: &translation}}, translation.Version, nil
	case harmoniafeed.KindTranslationComment:
		var comment harmoniav1.Comment
		var commentType string
		var mentioned []byte
		var resolvedAt, editedAt *time.Time
		var createdAt, updatedAt time.Time
		var authorFirst, authorLast, resolverFirst, resolverLast *string
		if err := rows.Scan(&comment.Id, &comment.KeyId, &comment.Locale, &commentType, &comment.Text,
			&comment.AuthorUserId, &comment.ParentId, &mentioned, &comment.IssueType, &resolvedAt,
			&comment.ResolvedByUserId, &comment.Version, &createdAt, &updatedAt, &comment.Status, &authorFirst,
			&authorLast, &resolverFirst, &resolverLast, &comment.LinkedToQuery, &editedAt); err != nil {
			return nil, 0, err
		}
		if len(mentioned) > 0 {
			// A malformed list mentions no one; the comment still syncs.
			_ = json.Unmarshal(mentioned, &comment.MentionedUserIds)
		}
		comment.Type = commentTypeOf(commentType)
		comment.EditedAt = optionalTimestamp(editedAt)
		comment.AuthorName = personName(authorFirst, authorLast)
		comment.ResolvedByName = personName(resolverFirst, resolverLast)
		comment.ResolvedAt = optionalTimestamp(resolvedAt)
		comment.CreatedAt = timestamppb.New(createdAt)
		comment.UpdatedAt = timestamppb.New(updatedAt)
		return &harmoniav1.Record{Entity: &harmoniav1.Record_Comment{Comment: &comment}}, comment.Version, nil
	case harmoniafeed.KindSegmentLock:
		var lock harmoniav1.SegmentLock
		var createdAt time.Time
		if err := rows.Scan(&lock.Id, &lock.KeyId, &lock.Locale, &lock.LockedByUserId, &lock.Version, &createdAt); err != nil {
			return nil, 0, err
		}
		lock.CreatedAt = timestamppb.New(createdAt)
		return &harmoniav1.Record{Entity: &harmoniav1.Record_SegmentLock{SegmentLock: &lock}}, lock.Version, nil
	default:
		return nil, 0, fmt.Errorf("unknown entity kind %q", kind)
	}
}

// personName is a person's name, or empty. An email address never stands in for it: the
// scope's readers include people here only through a task.
func personName(first, last *string) string {
	if name := contenteditor.FormatAuthor(first, last, nil); name != nil {
		return *name
	}
	return ""
}

func recordID(record *harmoniav1.Record) string {
	switch entity := record.GetEntity().(type) {
	case *harmoniav1.Record_Key:
		return entity.Key.GetId()
	case *harmoniav1.Record_Translation:
		return entity.Translation.GetId()
	case *harmoniav1.Record_Comment:
		return entity.Comment.GetId()
	case *harmoniav1.Record_SegmentLock:
		return entity.SegmentLock.GetId()
	case *harmoniav1.Record_JobStatus:
		return entity.JobStatus.GetId()
	case *harmoniav1.Record_QaScanStatus:
		return entity.QaScanStatus.GetId()
	case *harmoniav1.Record_SourceImportStatus:
		return entity.SourceImportStatus.GetId()
	case *harmoniav1.Record_Query:
		return entity.Query.GetId()
	case *harmoniav1.Record_QueryReply:
		return entity.QueryReply.GetId()
	case *harmoniav1.Record_GlossaryConcept:
		return entity.GlossaryConcept.GetId()
	case *harmoniav1.Record_LanguageResources:
		return entity.LanguageResources.GetId()
	case *harmoniav1.Record_ListStatus:
		return entity.ListStatus.GetId()
	default:
		return ""
	}
}

func optionalTimestamp(value *time.Time) *timestamppb.Timestamp {
	if value == nil {
		return nil
	}
	return timestamppb.New(*value)
}

func entityKind(kind harmoniafeed.EntityKind) harmoniav1.EntityKind {
	switch kind {
	case harmoniafeed.KindTranslation:
		return harmoniav1.EntityKind_ENTITY_KIND_TRANSLATION
	case harmoniafeed.KindTranslationKey:
		return harmoniav1.EntityKind_ENTITY_KIND_KEY
	case harmoniafeed.KindTranslationComment:
		return harmoniav1.EntityKind_ENTITY_KIND_COMMENT
	case harmoniafeed.KindSegmentLock:
		return harmoniav1.EntityKind_ENTITY_KIND_SEGMENT_LOCK
	case kindJob:
		return harmoniav1.EntityKind_ENTITY_KIND_JOB_STATUS
	case kindQARun:
		return harmoniav1.EntityKind_ENTITY_KIND_QA_SCAN_STATUS
	case kindSourceImport:
		return harmoniav1.EntityKind_ENTITY_KIND_SOURCE_IMPORT_STATUS
	case harmoniafeed.KindQuery:
		return harmoniav1.EntityKind_ENTITY_KIND_QUERY
	case harmoniafeed.KindQueryReply:
		return harmoniav1.EntityKind_ENTITY_KIND_QUERY_REPLY
	case harmoniafeed.KindGlossaryConcept:
		return harmoniav1.EntityKind_ENTITY_KIND_GLOSSARY_CONCEPT
	case harmoniafeed.KindDictionary:
		return harmoniav1.EntityKind_ENTITY_KIND_LANGUAGE_RESOURCES
	case kindList:
		return harmoniav1.EntityKind_ENTITY_KIND_LIST_STATUS
	default:
		return harmoniav1.EntityKind_ENTITY_KIND_UNSPECIFIED
	}
}

func translationStatus(status string) harmoniav1.TranslationStatus {
	switch status {
	case "draft":
		return harmoniav1.TranslationStatus_TRANSLATION_STATUS_DRAFT
	case "needs_review":
		return harmoniav1.TranslationStatus_TRANSLATION_STATUS_NEEDS_REVIEW
	case "approved":
		return harmoniav1.TranslationStatus_TRANSLATION_STATUS_APPROVED
	case "rejected":
		return harmoniav1.TranslationStatus_TRANSLATION_STATUS_REJECTED
	default:
		return harmoniav1.TranslationStatus_TRANSLATION_STATUS_UNSPECIFIED
	}
}

func translationOrigin(origin string) harmoniav1.TranslationOrigin {
	switch origin {
	case "machine":
		return harmoniav1.TranslationOrigin_TRANSLATION_ORIGIN_MACHINE
	case "machine_post_edited":
		return harmoniav1.TranslationOrigin_TRANSLATION_ORIGIN_MACHINE_POST_EDITED
	case "human":
		return harmoniav1.TranslationOrigin_TRANSLATION_ORIGIN_HUMAN
	case "memory":
		return harmoniav1.TranslationOrigin_TRANSLATION_ORIGIN_MEMORY
	case "unknown":
		return harmoniav1.TranslationOrigin_TRANSLATION_ORIGIN_UNKNOWN
	default:
		return harmoniav1.TranslationOrigin_TRANSLATION_ORIGIN_UNSPECIFIED
	}
}

func commentTypeOf(commentType string) harmoniav1.CommentType {
	switch commentType {
	case "comment":
		return harmoniav1.CommentType_COMMENT_TYPE_COMMENT
	case "issue":
		return harmoniav1.CommentType_COMMENT_TYPE_ISSUE
	default:
		return harmoniav1.CommentType_COMMENT_TYPE_UNSPECIFIED
	}
}

func attribution(actor *harmoniafeed.Actor) *harmoniav1.Attribution {
	if actor == nil {
		return nil
	}
	attribution := &harmoniav1.Attribution{UserId: actor.UserID}
	switch actor.Kind {
	case "user":
		attribution.Kind = harmoniav1.ActorKind_ACTOR_KIND_USER
	case "agent":
		attribution.Kind = harmoniav1.ActorKind_ACTOR_KIND_AGENT
	case "system", "api_key":
		// An API key write is an integration acting for its owner: a system write.
		attribution.Kind = harmoniav1.ActorKind_ACTOR_KIND_SYSTEM
	}
	return attribution
}
