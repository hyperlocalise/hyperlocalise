package nativeproject

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5"
)

// branchApplyGroup is how many strings a merge or sync writes with one set of statements. Each
// group takes the same number of statements however many strings it has.
const branchApplyGroup = 1000

type applyOptions struct {
	// baseSide is the side that holds the recorded base.
	baseSide branchBaseSide
	// baseSettings are the settings both sides last agreed on, by the parent's key id.
	baseSettings map[string]*branchSettings
	// written, when set, collects the ids of the source keys whose source text was written.
	written map[string]bool
	// propagateRemovals hides on the target the keys a merge's source removed.
	propagateRemovals bool
	// keepHidden keeps a key as it is on the target, hidden or shown, when a sync writes source text:
	// one the branch hid stays hidden, and one an upload to the parent removed stays shown. A merge
	// shows again a key an upload to the target removed.
	keepHidden bool
	// actorUserID is recorded on the revisions; empty records the system.
	actorUserID string
}

// branchKeyWrite is one string a merge or sync writes onto the target.
type branchKeyWrite struct {
	change       MergeChange
	snapshot     keySnapshot
	fileID       *string
	writesSource bool
	// What the target has, or keyID alone for a string this adds.
	keyID        string
	existed      bool
	targetSource string
	held         branchSettings
}

func (w branchKeyWrite) identity() string {
	return keyIdentity(w.change.SourcePath, w.change.Key)
}

// carriedTranslation is one translation written onto the target's string keyID.
type carriedTranslation struct {
	keyID string
	translationSnapshot
}

type branchApplier struct {
	db                         DB
	organizationID, projectID  string
	sourceBranch, targetBranch string
	useBranch                  bool
	sourceChangeNeedsReview    bool
	opts                       applyOptions
	fileIDByPath               map[string]string
	// addedByPath has the strings this adds to each file, by key, to place among the target's own
	// afterwards.
	addedByPath map[string]map[string]string
	// added has the ids of the strings the last applyChanges added, by identity.
	added    map[string]string
	compared comparedKeys
}

func newBranchApplier(
	db DB,
	organizationID, projectID, sourceBranch, targetBranch, strategy string,
	opts applyOptions,
) *branchApplier {
	return &branchApplier{
		db: db, organizationID: organizationID, projectID: projectID,
		sourceBranch: sourceBranch, targetBranch: targetBranch, useBranch: strategy == "use_branch", opts: opts,
		addedByPath: map[string]map[string]string{},
	}
}

// applyChanges writes changes onto the target. sourceKeys and targetKeys are the keys of both
// branches as the changes were found in them. A caller with many changes can pass them in parts.
func (a *branchApplier) applyChanges(ctx context.Context, changes []MergeChange, sourceKeys, targetKeys []keySnapshot) error {
	a.added = map[string]string{}
	accepted := make([]MergeChange, 0, len(changes))
	removed := []string{}
	for _, change := range changes {
		if change.Kind == "removed" {
			removed = append(removed, change.targetID)
			continue
		}
		writesSource := change.SourceChanged || (change.SourceConflicted && a.useBranch)
		if !writesSource && len(change.Translations) == 0 && (!a.useBranch || len(change.ConflictedTranslations) == 0) {
			continue
		}
		accepted = append(accepted, change)
	}
	if a.opts.propagateRemovals && len(removed) > 0 {
		if err := hideRemovedKeys(ctx, a.db, removed); err != nil {
			return err
		}
	}
	if len(accepted) == 0 {
		return nil
	}
	sourceByID := make(map[string]*keySnapshot, len(sourceKeys))
	for i := range sourceKeys {
		sourceByID[keyIdentity(sourceKeys[i].sourcePath, sourceKeys[i].key)] = &sourceKeys[i]
	}
	a.compared = newComparedKeys(targetKeys)
	if a.fileIDByPath == nil {
		if err := a.load(ctx); err != nil {
			return err
		}
	}

	group := make([]branchKeyWrite, 0, min(len(accepted), branchApplyGroup))
	inGroup := map[string]bool{}
	flush := func() error {
		if len(group) == 0 {
			return nil
		}
		if err := a.apply(ctx, group); err != nil {
			return err
		}
		group = group[:0]
		clear(inGroup)
		return nil
	}
	for _, change := range accepted {
		write := branchKeyWrite{
			change:       change,
			writesSource: change.SourceChanged || (change.SourceConflicted && a.useBranch),
		}
		identity := write.identity()
		snapshot, ok := sourceByID[identity]
		if !ok {
			continue
		}
		write.snapshot = *snapshot
		// Strings in no file can share a key. The second one meets the row the first one wrote,
		// which one statement cannot do.
		if len(group) == branchApplyGroup || inGroup[identity] {
			if err := flush(); err != nil {
				return err
			}
		}
		fileID, err := a.targetFile(ctx, change.SourcePath)
		if err != nil {
			return err
		}
		write.fileID = fileID
		group = append(group, write)
		inGroup[identity] = true
	}
	return flush()
}

// placeAdded gives the strings that were added their place among the target's own. source returns
// the source branch's strings of a file that have a place, in order.
func (a *branchApplier) placeAdded(ctx context.Context, source func(path string) ([]positionedKey, error)) error {
	for path, added := range a.addedByPath {
		positioned, err := source(path)
		if err != nil {
			return err
		}
		if err := placeAddedKeys(ctx, a.db, a.projectID, a.targetBranch, path, positioned, added); err != nil {
			return err
		}
	}
	return nil
}

// load reads the target's files and the project's review setting.
func (a *branchApplier) load(ctx context.Context) error {
	rows, err := a.db.Query(ctx, `
		select id::text, source_path from repository_source_files
		where project_id = $1 and branch_name = $2`, a.projectID, a.targetBranch)
	if err != nil {
		return err
	}
	defer rows.Close()
	a.fileIDByPath = map[string]string{}
	for rows.Next() {
		var id, path string
		if err := rows.Scan(&id, &path); err != nil {
			return err
		}
		a.fileIDByPath[path] = id
	}
	if err := rows.Err(); err != nil {
		return err
	}
	err = a.db.QueryRow(ctx, `
		select approved_translations_on_source_change = 'needs_review' from projects where id::text = $1`,
		a.projectID).Scan(&a.sourceChangeNeedsReview)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	return err
}

// targetFile returns the target's file at path, made from the source branch's when the target has
// none. A string in no file has none.
func (a *branchApplier) targetFile(ctx context.Context, path *string) (*string, error) {
	if path == nil || *path == "" {
		return nil, nil
	}
	if id, found := a.fileIDByPath[*path]; found {
		return &id, nil
	}
	created, err := copyBranchFile(ctx, a.db, a.projectID, a.sourceBranch, *path, a.targetBranch)
	if errors.Is(err, pgx.ErrNoRows) {
		err = a.db.QueryRow(ctx, `
			insert into repository_source_files (organization_id, project_id, source_path, branch_name)
			values ($1, $2, $3, $4)
			returning id::text`,
			a.organizationID, a.projectID, *path, a.targetBranch).Scan(&created)
	}
	if err != nil {
		return nil, err
	}
	a.fileIDByPath[*path] = created
	return &created, nil
}

// apply writes one group of strings with their translations. No two are the same string.
func (a *branchApplier) apply(ctx context.Context, group []branchKeyWrite) error {
	// Every translation writer takes the key's row lock before it reads the segment locks, so a
	// lock set at the same time is either seen here or waits for this write.
	if err := a.lockTargetKeys(ctx, group); err != nil {
		return err
	}
	if err := a.compared.check(ctx, a.db, group); err != nil {
		return err
	}
	if err := a.insertKeys(ctx, group); err != nil {
		return err
	}
	for _, write := range group {
		a.compared.written[write.keyID] = true
	}
	if err := a.updateKeys(ctx, group); err != nil {
		return err
	}
	locked, err := a.lockedSegments(ctx, group)
	if err != nil {
		return err
	}
	// A locked segment on the receiving branch keeps its translation, as it does for every
	// other writer; the merge or sync carries over the rest.
	carried := []carriedTranslation{}
	outdated, toReview := []string{}, []string{}
	for _, write := range group {
		if a.opts.written != nil && write.writesSource {
			a.opts.written[write.snapshot.id] = true
		}
		carry := func(items []MergeTranslation) {
			for _, item := range items {
				translation := write.snapshot.translation(item.Locale)
				if translation == nil || locked[segment{write.keyID, item.Locale}] {
					continue
				}
				carried = append(carried, carriedTranslation{keyID: write.keyID, translationSnapshot: *translation})
			}
		}
		carry(write.change.Translations)
		if a.useBranch {
			carry(write.change.ConflictedTranslations)
		}
		if write.existed && write.writesSource && write.targetSource != write.snapshot.sourceText {
			outdated = append(outdated, write.keyID)
			// Surrounding whitespace alone is not a source change, as on import and the public API.
			if a.sourceChangeNeedsReview && strings.TrimSpace(write.targetSource) != strings.TrimSpace(write.snapshot.sourceText) {
				toReview = append(toReview, write.keyID)
			}
		}
	}
	if len(outdated) > 0 {
		// The target's translations were written for its old source, as when any source
		// writer changes it; the ones this merge carries over take the branch's state below.
		if _, err := a.db.Exec(ctx, `
			update project_translations set source_outdated = true
			where translation_key_id = any($1::uuid[]) and not source_outdated and text <> ''`, outdated); err != nil {
			return fmt.Errorf("mark branch translations outdated: %w", err)
		}
	}
	if err := a.sendApprovedTranslationsToReview(ctx, toReview, carried); err != nil {
		return err
	}
	return a.writeTranslations(ctx, carried)
}

// lockTargetKeys finds the group's strings on the target, takes their row locks and notes what
// each one holds. Every merge takes the locks in the order of the ids.
func (a *branchApplier) lockTargetKeys(ctx context.Context, group []branchKeyWrite) error {
	byTarget := make(map[string]*branchKeyWrite, len(group))
	var fileIDs, fileKeys, looseKeys []string
	for i := range group {
		write := &group[i]
		if write.fileID == nil {
			looseKeys = append(looseKeys, write.snapshot.key)
			byTarget["::"+write.snapshot.key] = write
			continue
		}
		fileIDs = append(fileIDs, *write.fileID)
		fileKeys = append(fileKeys, write.snapshot.key)
		byTarget[*write.fileID+"::"+write.snapshot.key] = write
	}
	read := func(sql string, args ...any) error {
		rows, err := a.db.Query(ctx, sql, args...)
		if err != nil {
			return fmt.Errorf("lock branch keys: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			var fileID *string
			var id, key, sourceText string
			var held branchSettings
			if err := rows.Scan(&id, &fileID, &key, &sourceText, &held.Context, &held.MaxLength, &held.Tags); err != nil {
				return fmt.Errorf("lock branch keys: %w", err)
			}
			target := "::" + key
			if fileID != nil {
				target = *fileID + target
			}
			// Strings in no file can share a key; the first one stands for them.
			if write := byTarget[target]; write != nil && !write.existed {
				write.keyID, write.targetSource, write.held, write.existed = id, sourceText, held, true
			}
		}
		if err := rows.Err(); err != nil {
			return fmt.Errorf("lock branch keys: %w", err)
		}
		return nil
	}
	const columns = `k.id::text, k.repository_source_file_id::text, k.key, k.source_text, k.context, k.max_length, k.tags`
	// Two statements, because only a plain equality or a plain null test uses the index on
	// project, file and key.
	if len(fileKeys) > 0 {
		if err := read(`
			select `+columns+`
			from unnest($3::uuid[], $4::text[]) as v(file_id, key)
			join project_translation_keys k on k.project_id = $1 and k.repository_source_file_id = v.file_id and k.key = v.key
			where k.branch_name = $2
			order by k.id
			for no key update of k`, a.projectID, a.targetBranch, fileIDs, fileKeys); err != nil {
			return err
		}
	}
	if len(looseKeys) > 0 {
		return read(`
			select `+columns+`
			from project_translation_keys k
			where k.project_id = $1 and k.branch_name = $2 and k.repository_source_file_id is null
				and k.key = any($3::text[])
			order by k.id
			for no key update of k`, a.projectID, a.targetBranch, looseKeys)
	}
	return nil
}

// insertKeys adds the group's strings the target lacks.
func (a *branchApplier) insertKeys(ctx context.Context, group []branchKeyWrite) error {
	type row struct {
		ID                 string     `json:"id"`
		FileID             *string    `json:"file_id"`
		Key                string     `json:"key"`
		SourceText         string     `json:"source_text"`
		NormalizedText     string     `json:"normalized_source_text"`
		Context            *string    `json:"context"`
		Type               *string    `json:"type"`
		MaxLength          *int       `json:"max_length"`
		Tags               []string   `json:"tags"`
		IsHidden           bool       `json:"is_hidden"`
		PluralCategory     *string    `json:"plural_category"`
		PluralTargetOnly   bool       `json:"plural_target_only"`
		ImportedSourceText *string    `json:"imported_source_text"`
		DesignURL          *string    `json:"design_url"`
		HiddenBySyncAt     *time.Time `json:"hidden_by_sync_at"`
		ContextEditedAt    *time.Time `json:"context_edited_at"`
		Metadata           string     `json:"metadata"`
		InlineTags         *string    `json:"inline_tags"`
		SourceApprovedAt   *time.Time `json:"source_approved_at"`
		SourceApprovedBy   *string    `json:"source_approved_by_user_id"`
	}
	rows := []row{}
	for i := range group {
		write := &group[i]
		if write.existed {
			continue
		}
		write.keyID = uuid.NewString()
		a.added[write.identity()] = write.keyID
		s := write.snapshot
		rows = append(rows, row{
			ID: write.keyID, FileID: write.fileID, Key: s.key, SourceText: s.sourceText,
			NormalizedText: memoryinterchange.FoldSourceText(s.sourceText), Context: s.context, Type: s.keyType,
			MaxLength: s.maxLength, Tags: s.tags, IsHidden: s.isHidden,
			PluralCategory: s.pluralCategory, PluralTargetOnly: s.pluralTarget,
			ImportedSourceText: s.importedSourceText, DesignURL: s.designURL, HiddenBySyncAt: s.hiddenBySyncAt,
			ContextEditedAt: s.contextEditedAt,
			Metadata:        s.metadata, InlineTags: s.inlineTags,
			SourceApprovedAt: s.sourceApprovedAt, SourceApprovedBy: s.sourceApprovedBy,
		})
		if path := write.change.SourcePath; path != nil {
			if a.addedByPath[*path] == nil {
				a.addedByPath[*path] = map[string]string{}
			}
			a.addedByPath[*path][s.key] = write.keyID
		}
	}
	return execRows(ctx, a.db, "add branch keys", rows, `
		insert into project_translation_keys (
			id, organization_id, project_id, repository_source_file_id, key, branch_name,
			source_text, normalized_source_text, context, type, max_length, tags, is_hidden,
			plural_category, plural_target_only,
			imported_source_text, design_url, hidden_by_sync_at, context_edited_at, metadata, inline_tags,
			source_approved_at, source_approved_by_user_id
		)
		select v.id, $2::uuid, $3, v.file_id, v.key, $4,
			v.source_text, v.normalized_source_text, v.context, v.type, v.max_length, v.tags, v.is_hidden,
			v.plural_category, v.plural_target_only,
			v.imported_source_text, v.design_url, v.hidden_by_sync_at, v.context_edited_at, v.metadata::jsonb, v.inline_tags::jsonb,
			v.source_approved_at, v.source_approved_by_user_id
		from json_to_recordset($1::text::json) as v(
			id uuid, file_id uuid, key text, source_text text, normalized_source_text text, context text, type text,
			max_length integer, tags text[], is_hidden boolean, plural_category text, plural_target_only boolean,
			imported_source_text text, design_url text, hidden_by_sync_at timestamptz,
			context_edited_at timestamptz, metadata text, inline_tags text,
			source_approved_at timestamptz, source_approved_by_user_id uuid
		)`, a.organizationID, a.projectID, a.targetBranch)
}

// updateKeys writes the source text of the group's strings the target already had.
func (a *branchApplier) updateKeys(ctx context.Context, group []branchKeyWrite) error {
	type row struct {
		ID               string     `json:"id"`
		ContextEditedAt  *time.Time `json:"context_edited_at"`
		SourceText       string     `json:"source_text"`
		NormalizedText   string     `json:"normalized_source_text"`
		Context          *string    `json:"context"`
		Type             *string    `json:"type"`
		MaxLength        *int       `json:"max_length"`
		Tags             []string   `json:"tags"`
		IsHidden         bool       `json:"is_hidden"`
		RemovedByUpload  bool       `json:"removed_by_upload"`
		PluralCategory   *string    `json:"plural_category"`
		PluralTargetOnly bool       `json:"plural_target_only"`
		InlineTags       *string    `json:"inline_tags"`
		SourceApprovedAt *time.Time `json:"source_approved_at"`
		SourceApprovedBy *string    `json:"source_approved_by_user_id"`
	}
	rows := []row{}
	for _, write := range group {
		if !write.existed || !write.writesSource {
			continue
		}
		s := write.snapshot
		var base *branchSettings
		switch a.opts.baseSide {
		case branchBaseOnFrom:
			base = a.opts.baseSettings[write.keyID]
		case branchBaseOnTo:
			base = a.opts.baseSettings[s.id]
		}
		settings := mergeBranchSettings(base, s.settings(), write.held, a.useBranch)
		// A note is marked as a person's only by the side it comes from.
		contextEditedAt := s.contextEditedAt
		if !equalPointers(settings.Context, s.context) {
			contextEditedAt = nil
		}
		rows = append(rows, row{
			ID: write.keyID, SourceText: s.sourceText, NormalizedText: memoryinterchange.FoldSourceText(s.sourceText),
			Context: settings.Context, ContextEditedAt: contextEditedAt, Type: s.keyType, MaxLength: settings.MaxLength, Tags: settings.Tags,
			IsHidden: s.isHidden, RemovedByUpload: s.removedByUpload(),
			PluralCategory: s.pluralCategory, PluralTargetOnly: s.pluralTarget, InlineTags: s.inlineTags,
			SourceApprovedAt: s.sourceApprovedAt, SourceApprovedBy: s.sourceApprovedBy,
		})
	}
	return execRows(ctx, a.db, "update branch keys", rows, `
		update project_translation_keys k
		set source_text = v.source_text, normalized_source_text = v.normalized_source_text,
			context = v.context,
			context_edited_at = case when v.context is distinct from k.context then v.context_edited_at
				else coalesce(k.context_edited_at, v.context_edited_at) end,
			type = v.type, max_length = v.max_length, tags = v.tags,
			plural_category = v.plural_category, plural_target_only = v.plural_target_only,
			inline_tags = v.inline_tags::jsonb,
			-- The text that comes over brings its approval, or the lack of one. The same text keeps
			-- whichever side approved it.
			source_approved_at = case when v.source_text = k.source_text
				then coalesce(k.source_approved_at, v.source_approved_at) else v.source_approved_at end,
			source_approved_by_user_id = case when v.source_text = k.source_text and k.source_approved_at is not null
				then k.source_approved_by_user_id else v.source_approved_by_user_id end,
			is_hidden = case when $2 then k.is_hidden or (v.is_hidden and not v.removed_by_upload) else v.is_hidden end,
			hidden_by_sync_at = case when $2 then k.hidden_by_sync_at else null end,
			updated_at = now()
		from json_to_recordset($1::text::json) as v(
			id uuid, source_text text, normalized_source_text text, context text, context_edited_at timestamptz,
			type text, max_length integer, tags text[], is_hidden boolean, removed_by_upload boolean, plural_category text,
			plural_target_only boolean, inline_tags text, source_approved_at timestamptz, source_approved_by_user_id uuid
		)
		where k.id = v.id`, a.opts.keepHidden)
}

// execRows runs a statement whose first argument is rows as a JSON array. It does nothing without rows.
func execRows[T any](ctx context.Context, db DB, action string, rows []T, sql string, args ...any) error {
	if len(rows) == 0 {
		return nil
	}
	encoded, err := json.Marshal(rows)
	if err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	if _, err := db.Exec(ctx, sql, append([]any{string(encoded)}, args...)...); err != nil {
		return fmt.Errorf("%s: %w", action, err)
	}
	return nil
}

// segment is one string in one locale.
type segment struct {
	keyID, locale string
}

// lockedSegments returns the locked segments of the group's strings.
func (a *branchApplier) lockedSegments(ctx context.Context, group []branchKeyWrite) (map[segment]bool, error) {
	ids := make([]string, len(group))
	for i, write := range group {
		ids[i] = write.keyID
	}
	rows, err := a.db.Query(ctx, `
		select external_string_id, target_locale from project_cat_segment_locks
		where organization_id = $1 and project_id = $2 and external_string_id = any($3::text[])`,
		a.organizationID, a.projectID, ids)
	if err != nil {
		return nil, fmt.Errorf("find locked branch segments: %w", err)
	}
	defer rows.Close()
	locked := map[segment]bool{}
	for rows.Next() {
		var s segment
		if err := rows.Scan(&s.keyID, &s.locale); err != nil {
			return nil, fmt.Errorf("find locked branch segments: %w", err)
		}
		locked[s] = true
	}
	return locked, rows.Err()
}

func (a *branchApplier) actorKind() string {
	if a.opts.actorUserID != "" {
		return "user"
	}
	return "system"
}

func segmentArrays(translations []carriedTranslation) (keyIDs, locales []string) {
	keyIDs, locales = make([]string, len(translations)), make([]string, len(translations))
	for i, t := range translations {
		keyIDs[i], locales[i] = t.keyID, t.locale
	}
	return keyIDs, locales
}

// sendApprovedTranslationsToReview moves the approved translations of the strings keyIDs to
// needs_review after a merge or sync changed their source text, keeping their text, and records a
// revision for each: a baseline of the earlier state for a translation without history, then the
// new state. A locked translation stays approved, as on import, and so do the carried ones, which
// writeTranslations overwrites. The caller holds the strings' row locks.
func (a *branchApplier) sendApprovedTranslationsToReview(ctx context.Context, keyIDs []string, carried []carriedTranslation) error {
	if len(keyIDs) == 0 {
		return nil
	}
	const match = `t.translation_key_id = any($1::uuid[]) and t.status = 'approved'
		and not exists (
			select 1 from unnest($2::uuid[], $3::text[]) as carried(key_id, locale)
			where carried.key_id = t.translation_key_id and carried.locale = t.target_locale
		)
		and not exists (
			select 1 from project_cat_segment_locks l
			where l.organization_id = $4 and l.project_id = $5
				and l.external_string_id = t.translation_key_id::text and l.target_locale = t.target_locale
		)`
	carriedKeys, carriedLocales := segmentArrays(carried)
	if _, err := a.db.Exec(ctx, `
		insert into project_translation_revisions (
			organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
			provenance, origin, source_job_id, actor_kind, created_at
		)
		select t.organization_id, t.project_id, t.id, t.translation_key_id, t.target_locale, t.text, t.status,
			t.provenance, t.origin, t.source_job_id,
			case t.provenance when 'agent' then 'agent' when 'manual' then 'user' else 'system' end,
			t.updated_at
		from project_translations t
		where `+match+`
			and not exists (select 1 from project_translation_revisions r where r.translation_id = t.id)`,
		keyIDs, carriedKeys, carriedLocales, a.organizationID, a.projectID); err != nil {
		return fmt.Errorf("record reviewed branch translations: %w", err)
	}
	if _, err := a.db.Exec(ctx, `
		with moved as (
			update project_translations t
			set status = 'needs_review', reviewed_by_user_id = null, reviewed_at = null,
				source_outdated = true, updated_at = now()
			where `+match+`
			returning t.organization_id, t.project_id, t.id, t.translation_key_id, t.target_locale, t.text,
				t.status, t.provenance, t.origin, t.source_job_id
		)
		insert into project_translation_revisions (
			organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
			provenance, origin, source_job_id, actor_kind, actor_user_id, created_at
		)
		select organization_id, project_id, id, translation_key_id, target_locale, text, status,
			provenance, origin, source_job_id, $6, $7::uuid, clock_timestamp()
		from moved`,
		keyIDs, carriedKeys, carriedLocales, a.organizationID, a.projectID,
		a.actorKind(), nullableUser(a.opts.actorUserID)); err != nil {
		return fmt.Errorf("send branch translations to review: %w", err)
	}
	return nil
}

// writeTranslations writes the translations a merge or sync carries over, with their review, and
// records revisions as the editor does: a baseline of the earlier state for a translation without
// history, then the new state.
func (a *branchApplier) writeTranslations(ctx context.Context, carried []carriedTranslation) error {
	if len(carried) == 0 {
		return nil
	}
	keyIDs, locales := segmentArrays(carried)
	if _, err := a.db.Exec(ctx, `
		insert into project_translation_revisions (
			organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
			provenance, origin, source_job_id, actor_kind, created_at
		)
		select t.organization_id, t.project_id, t.id, t.translation_key_id, t.target_locale, t.text, t.status,
			t.provenance, t.origin, t.source_job_id,
			case t.provenance when 'agent' then 'agent' when 'manual' then 'user' else 'system' end,
			t.updated_at
		from unnest($1::uuid[], $2::text[]) as v(key_id, locale)
		join project_translations t on t.translation_key_id = v.key_id and t.target_locale = v.locale
		where not exists (select 1 from project_translation_revisions r where r.translation_id = t.id)`,
		keyIDs, locales); err != nil {
		return fmt.Errorf("record replaced branch translations: %w", err)
	}
	type row struct {
		KeyID            string     `json:"key_id"`
		Locale           string     `json:"locale"`
		Text             string     `json:"text"`
		Status           string     `json:"status"`
		Provenance       string     `json:"provenance"`
		Origin           string     `json:"origin"`
		ReviewedByUserID *string    `json:"reviewed_by_user_id"`
		ReviewedAt       *time.Time `json:"reviewed_at"`
		SourceOutdated   bool       `json:"source_outdated"`
	}
	rows := make([]row, len(carried))
	outdated := []carriedTranslation{}
	for i, t := range carried {
		rows[i] = row{
			KeyID: t.keyID, Locale: t.locale, Text: t.text, Status: t.status, Provenance: t.provenance, Origin: t.origin,
			ReviewedByUserID: t.reviewedByUserID, ReviewedAt: t.reviewedAt, SourceOutdated: t.sourceOutdated,
		}
		if t.sourceOutdated {
			outdated = append(outdated, t)
		}
	}
	if err := execRows(ctx, a.db, "write branch translations", rows, `
		with saved as (
			insert into project_translations (
				organization_id, project_id, translation_key_id, target_locale, text, status,
				provenance, origin, reviewed_by_user_id, reviewed_at, source_outdated
			)
			select $2::uuid, $3, v.key_id, v.locale, v.text, v.status, v.provenance, v.origin,
				v.reviewed_by_user_id, v.reviewed_at, v.source_outdated
			from json_to_recordset($1::text::json) as v(
				key_id uuid, locale text, text text, status project_translation_status,
				provenance project_translation_provenance, origin project_translation_origin,
				reviewed_by_user_id uuid, reviewed_at timestamptz, source_outdated boolean
			)
			on conflict (translation_key_id, target_locale) do update set
				text = excluded.text, status = excluded.status, provenance = excluded.provenance,
				origin = excluded.origin, reviewed_by_user_id = excluded.reviewed_by_user_id,
				reviewed_at = excluded.reviewed_at, source_outdated = excluded.source_outdated,
				updated_at = now()
			returning *
		)
		insert into project_translation_revisions (
			organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
			provenance, origin, source_job_id, actor_kind, actor_user_id, created_at
		)
		select organization_id, project_id, id, translation_key_id, target_locale, text, status,
			provenance, origin, source_job_id, $4, $5::uuid, clock_timestamp()
		from saved`,
		a.organizationID, a.projectID, a.actorKind(), nullableUser(a.opts.actorUserID)); err != nil {
		return err
	}
	if len(outdated) == 0 {
		return nil
	}
	// The upsert's new text lets the clear_project_translation_source_outdated trigger drop the
	// flag; an outdated translation on the branch stays outdated here. Text is unchanged in this
	// write, so the trigger keeps it.
	keyIDs, locales = segmentArrays(outdated)
	if _, err := a.db.Exec(ctx, `
		update project_translations t set source_outdated = true
		from unnest($1::uuid[], $2::text[]) as v(key_id, locale)
		where t.translation_key_id = v.key_id and t.target_locale = v.locale and not t.source_outdated`,
		keyIDs, locales); err != nil {
		return fmt.Errorf("keep branch translations outdated: %w", err)
	}
	return nil
}

// hideRemovedKeys hides on the target the keys the merged branch removed, as an upload without
// them does: an upload that has one again shows it again, and merging the target into its own
// parent carries the removal on.
func hideRemovedKeys(ctx context.Context, db DB, ids []string) error {
	if _, err := db.Exec(ctx, `
		update project_translation_keys
		set is_hidden = true, hidden_by_sync_at = now(), updated_at = now()
		where id = any($1::uuid[]) and not is_hidden`, ids); err != nil {
		return fmt.Errorf("hide removed branch keys: %w", err)
	}
	return nil
}
