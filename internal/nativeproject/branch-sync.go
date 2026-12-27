package nativeproject

import (
	"context"
	"fmt"
	"slices"
)

// syncComparison is a parent compared with the branch that syncs from it.
type syncComparison struct {
	branchComparison
	synced syncedKeys
	// received has the parent keys the branch received, each with whether its settings are known. It
	// is nil when the branch has no usable record of them.
	received map[[16]byte]bool
}

func compareForSync(ctx context.Context, db DB, projectID string, parent, branch *branchRow) (syncComparison, error) {
	from, err := loadKeyDigests(ctx, db, projectID, parent.Name, branch.CreatedAt)
	if err != nil {
		return syncComparison{}, err
	}
	to, err := loadKeyDigests(ctx, db, projectID, branch.Name, branch.CreatedAt)
	if err != nil {
		return syncComparison{}, err
	}
	comparison := syncComparison{branchComparison: newBranchComparison(*branch, branchBaseOnTo, from, to)}
	synced, usable, err := findSyncedKeys(ctx, db, *branch)
	if err != nil {
		return syncComparison{}, err
	}
	comparison.synced = synced
	if usable {
		if comparison.received, err = loadReceivedKeys(ctx, db, branch.ID); err != nil {
			return syncComparison{}, err
		}
	}
	return comparison, nil
}

// needs reports whether a sync can have anything to write for a string of the parent: on the branch, as
// the branch's base, or in the record of received keys.
func (c syncComparison) needs(key keyDigest) bool {
	settingsKnown, had := c.received[key.id]
	onBranch := c.toIndex.find(c.to, key.identity)
	if len(onBranch) == 0 {
		// One the branch received and no longer has was removed there.
		return !had && !key.removed
	}
	if c.synced.ready && !settingsKnown {
		return true
	}
	// While the base is what the parent has, the parent changed nothing.
	return slices.ContainsFunc(onBranch, func(place int32) bool { return c.to[place].base != key.content })
}

// apply writes the parent's changes onto the branch, a batch at a time.
//
// The parent is not locked, so somebody can save there while the sync runs. Each of its strings is read
// once, and what the sync writes for it, the base it records and the settings it notes as received all
// come from that one read. So a change that commits later is a change for the next sync.
func (c syncComparison) apply(ctx context.Context, db DB, projectID string, parent, branch *branchRow, strategy string) error {
	applier := newBranchApplier(db, branch.OrganizationID, projectID, parent.Name, branch.Name, strategy, applyOptions{
		baseSide:   branchBaseOnTo,
		keepHidden: true,
	})
	for batch := range c.batchesOf(branchApplyGroup, c.needs) {
		parentKeys, err := c.loadParentKeys(ctx, db, batch.from)
		if err != nil {
			return err
		}
		branchKeys, err := loadUnchangedKeys(ctx, db, c.to, batch.to)
		if err != nil {
			return err
		}
		synced := c.synced
		if c.received != nil {
			ids := make([]string, len(parentKeys))
			for i, key := range parentKeys {
				ids[i] = key.id
			}
			synced.settings, err = loadSyncedSettings(ctx, db, `branch_id = $1 and parent_key_id = any($2::uuid[])`, branch.ID, ids)
			if err != nil {
				return err
			}
		}
		written := map[string]bool{}
		applier.opts.baseSettings, applier.opts.written = synced.settings, written
		changes := c.changes(parentKeys, branchKeys, synced.settings)
		if err := applier.applyChanges(ctx, changes, parentKeys, branchKeys); err != nil {
			return err
		}
		if err := rebaseBranchKeys(ctx, db, parentKeys, branchKeys, applier.added); err != nil {
			return err
		}
		if err := synced.record(ctx, db, branch.ID, parentKeys, branchKeys, written); err != nil {
			return err
		}
	}
	if err := applier.placeAdded(ctx, func(path string) ([]positionedKey, error) {
		keys, _, err := loadPositionedKeys(ctx, db, projectID, parent.Name, path)
		return keys, err
	}); err != nil {
		return err
	}
	if !c.synced.ready {
		return nil
	}
	return touchSyncRecord(ctx, db, branch.ID)
}

// loadParentKeys loads strings of the parent as they are now. One that was deleted since they were
// compared is left out.
func (c syncComparison) loadParentKeys(ctx context.Context, db DB, places []int32) ([]keySnapshot, error) {
	keys, err := loadDigestedKeys(ctx, db, c.from, places)
	if err != nil {
		return nil, err
	}
	compared := make(map[[16]byte]bool, len(places))
	for _, place := range places {
		compared[c.from[place].identity] = true
	}
	for _, key := range keys {
		// One that was renamed must be compared with other strings of the branch.
		if !compared[identityDigest(key.sourcePath, key.key)] {
			return nil, errBranchChanged
		}
	}
	return keys, nil
}

// rebaseBranchKeys records the parent's values as the branch's base after a sync, so the next merge or
// sync compares against what both sides now share. parentKeys are the values the sync copied, not
// the parent's current ones: a change the parent made since would otherwise read as already synced,
// and the branch's older value as a change to merge over it. branchKeys are the branch's keys before
// the sync, and added the ids of those the sync added, by identity; only bases that differ are written.
//
// A locked translation the branch did not change keeps its base: the sync skipped the parent's
// newer one, and taking that as the base would make the old text look like the branch's own change.
func rebaseBranchKeys(ctx context.Context, db DB, parentKeys, branchKeys []keySnapshot, added map[string]string) error {
	before := make(map[string]keySnapshot, len(branchKeys))
	idsByIdentity := make(map[string][]string, len(branchKeys)+len(added))
	for _, key := range branchKeys {
		identity := keyIdentity(key.sourcePath, key.key)
		before[identity] = key
		idsByIdentity[identity] = append(idsByIdentity[identity], key.id)
	}
	for identity, id := range added {
		idsByIdentity[identity] = append(idsByIdentity[identity], id)
	}
	var keyIDs, sourceTexts, textKeyIDs, locales []string
	var texts, statuses []*string
	for _, parent := range parentKeys {
		identity := keyIdentity(parent.sourcePath, parent.key)
		branch := before[identity]
		// Strings in no file can share a key.
		for _, id := range idsByIdentity[identity] {
			addText := func(locale string, text, status *string) {
				textKeyIDs = append(textKeyIDs, id)
				locales = append(locales, locale)
				texts = append(texts, text)
				statuses = append(statuses, status)
			}
			if branch.baseSourceText == nil || *branch.baseSourceText != parent.sourceText {
				keyIDs = append(keyIDs, id)
				sourceTexts = append(sourceTexts, parent.sourceText)
			}
			for _, t := range parent.translations {
				held := branch.translation(t.locale)
				if held == nil || held.baseText == nil || *held.baseText != t.text ||
					held.baseStatus == nil || *held.baseStatus != t.status {
					addText(t.locale, &t.text, &t.status)
				}
			}
			// The parent has no translation here, so there is none to share.
			for _, held := range branch.translations {
				if held.baseText != nil && parent.translation(held.locale) == nil {
					addText(held.locale, nil, nil)
				}
			}
		}
	}
	if len(keyIDs) > 0 {
		if _, err := db.Exec(ctx, `
			update project_translation_keys bk
			set branch_base_source_text = v.source_text
			from unnest($1::uuid[], $2::text[]) as v(id, source_text)
			where bk.id = v.id`, keyIDs, sourceTexts); err != nil {
			return fmt.Errorf("rebase branch keys: %w", err)
		}
	}
	if len(textKeyIDs) > 0 {
		if _, err := db.Exec(ctx, `
			update project_translations bt
			set branch_base_text = v.text, branch_base_status = v.status::project_translation_status
			from unnest($1::uuid[], $2::text[], $3::text[], $4::text[]) as v(key_id, locale, text, status)
			where bt.translation_key_id = v.key_id and bt.target_locale = v.locale
				and not (
					bt.branch_base_text is not distinct from bt.text
					and bt.branch_base_status is not distinct from bt.status
					and exists (
						select 1 from project_cat_segment_locks l
						where l.organization_id = bt.organization_id and l.project_id = bt.project_id
							and l.external_string_id = bt.translation_key_id::text and l.target_locale = bt.target_locale
					)
				)`,
			textKeyIDs, locales, texts, statuses); err != nil {
			return fmt.Errorf("rebase branch translations: %w", err)
		}
	}
	return nil
}
