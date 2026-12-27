package nativeproject

import (
	"cmp"
	"context"
	"crypto/sha256"
	"fmt"
	"hash/maphash"
	"iter"
	"slices"
	"time"
)

// A merge or sync compares every string of two branches, but usually writes few of them. It reads a
// digest of each string, which has the same small size however long the texts are, and loads the texts
// of only the strings that can differ, a batch at a time.

// keyDigest is what a merge or sync needs to know about a string to tell whether it must load it.
type keyDigest struct {
	id [16]byte
	// identity stands for the string on any branch (see keyIdentity).
	identity [16]byte
	// content is the same on two strings with the same source text and translations.
	content [16]byte
	// base is the content the recorded base stands for. It equals the content of a string that has the
	// source text and translations of the base, and no other translations.
	base [16]byte
	// stamp stands for the string's stamp (see keyStampSQL).
	stamp uint64
	// hidden and removed are isHidden and removedByUpload of the string.
	hidden, removed bool
	// createdLater reports that the string was made after the source branch.
	createdLater bool
	// recordedBase reports that the string has a recorded base.
	recordedBase bool
}

// changedSinceBase is keyChangedSinceBase of the string. It can also be true for one that only lost a
// translation.
func (d keyDigest) changedSinceBase() bool {
	return d.base != d.content
}

var stampSeed = maphash.MakeSeed()

func stampDigest(stamp string) uint64 {
	return maphash.String(stampSeed, stamp)
}

func identityDigest(path *string, key string) [16]byte {
	sum := sha256.Sum256([]byte(keyIdentity(path, key)))
	return [16]byte(sum[:16])
}

// loadKeyDigests reads the digest of every string of a branch.
func loadKeyDigests(ctx context.Context, db DB, projectID, branchName string, branchedAt time.Time) ([]keyDigest, error) {
	rows, err := db.Query(ctx, `
		select k.id, f.source_path, k.key,
			md5(json_build_array(k.source_text, translations.texts)::text)::uuid,
			md5(json_build_array(k.branch_base_source_text, translations.bases)::text)::uuid, `+keyStampSQL+`,
			k.is_hidden, k.is_hidden and k.hidden_by_sync_at is not null, k.created_at > $3,
			k.branch_base_source_text is not null
		from project_translation_keys k
		cross join lateral (
			select `+translationStampSQL+` as stamp,
				json_agg(json_build_array(t.target_locale, t.text, t.status) order by t.target_locale) as texts,
				json_agg(json_build_array(t.target_locale, t.branch_base_text, t.branch_base_status) order by t.target_locale)
					filter (where t.branch_base_text is not null) as bases
			from project_translations t
			where t.translation_key_id = k.id
		) translations
		left join repository_source_files f on f.id = k.repository_source_file_id
		where k.project_id = $1 and k.branch_name = $2`, projectID, branchName, branchedAt)
	if err != nil {
		return nil, fmt.Errorf("compare branch keys: %w", err)
	}
	defer rows.Close()
	digests := []keyDigest{}
	for rows.Next() {
		var digest keyDigest
		var path *string
		var key, stamp string
		if err := rows.Scan(&digest.id, &path, &key, &digest.content, &digest.base, &stamp,
			&digest.hidden, &digest.removed, &digest.createdLater, &digest.recordedBase); err != nil {
			return nil, fmt.Errorf("compare branch keys: %w", err)
		}
		digest.identity = identityDigest(path, key)
		digest.stamp = stampDigest(stamp)
		digests = append(digests, digest)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("compare branch keys: %w", err)
	}
	return digests, nil
}

// digestIndex holds the places of digests, ordered by identity.
type digestIndex []int32

func newDigestIndex(digests []keyDigest) digestIndex {
	index := make(digestIndex, len(digests))
	for i := range index {
		index[i] = int32(i)
	}
	slices.SortFunc(index, func(a, b int32) int {
		return cmp.Or(slices.Compare(digests[a].identity[:], digests[b].identity[:]), cmp.Compare(a, b))
	})
	return index
}

// find returns the places of the strings with an identity, in order. Strings in no file can share one.
func (index digestIndex) find(digests []keyDigest, identity [16]byte) []int32 {
	start, _ := slices.BinarySearchFunc(index, identity, func(place int32, identity [16]byte) int {
		return slices.Compare(digests[place].identity[:], identity[:])
	})
	end := start
	for end < len(index) && digests[index[end]].identity == identity {
		end++
	}
	return index[start:end]
}

// branchComparison compares the branch a merge or sync copies from with the one it copies to.
type branchComparison struct {
	// branch is the version branch of the pair: the source of a merge, and the target of a sync.
	branch             branchRow
	baseSide           branchBaseSide
	from, to           []keyDigest
	fromIndex, toIndex digestIndex
	// recordedBase reports that the branch recorded what it shares with the other one, so that a string
	// it lacks can be told from one it never had.
	recordedBase bool
}

// keyBatch is a part of the strings that can differ, as places in the digests of both branches. It
// has every target string that its source strings are compared with.
type keyBatch struct {
	from, to []int32
}

func compareBranches(ctx context.Context, db DB, projectID string, source, target *branchRow) (branchComparison, error) {
	from, err := loadKeyDigests(ctx, db, projectID, source.Name, source.CreatedAt)
	if err != nil {
		return branchComparison{}, err
	}
	to, err := loadKeyDigests(ctx, db, projectID, target.Name, source.CreatedAt)
	if err != nil {
		return branchComparison{}, err
	}
	return newBranchComparison(*source, mergeBaseSide(source, target), from, to), nil
}

func newBranchComparison(branch branchRow, baseSide branchBaseSide, from, to []keyDigest) branchComparison {
	var baseKeys []keyDigest
	switch baseSide {
	case branchBaseOnFrom:
		baseKeys = from
	case branchBaseOnTo:
		baseKeys = to
	}
	return branchComparison{
		branch: branch, baseSide: baseSide, from: from, to: to,
		fromIndex: newDigestIndex(from), toIndex: newDigestIndex(to),
		recordedBase: slices.ContainsFunc(baseKeys, func(key keyDigest) bool { return key.recordedBase }),
	}
}

// batches returns the strings that can differ in a merge, in batches of up to size source strings, or
// of target strings the source branch lacks. Those are left out without withRemovals. Every string
// that diffKeySnapshots finds a change for is in one, and some that it finds none for.
func (c branchComparison) batches(size int, withRemovals bool) iter.Seq[keyBatch] {
	withRemovals = withRemovals && c.baseSide == branchBaseOnFrom && c.recordedBase
	return func(yield func(keyBatch) bool) {
		for batch := range c.batchesOf(size, func(key keyDigest) bool { return c.mayDiffer(key, withRemovals) }) {
			if !yield(batch) {
				return
			}
		}
		if !withRemovals {
			return
		}
		lacking := []int32{}
		for place, key := range c.to {
			if !key.hidden && !key.createdLater && len(c.fromIndex.find(c.from, key.identity)) == 0 {
				lacking = append(lacking, int32(place))
			}
		}
		for places := range slices.Chunk(lacking, size) {
			if !yield(keyBatch{to: places}) {
				return
			}
		}
	}
}

// batchesOf returns the source strings that needed lets through, in batches of up to size, with the
// target strings they are compared with.
func (c branchComparison) batchesOf(size int, needed func(keyDigest) bool) iter.Seq[keyBatch] {
	return func(yield func(keyBatch) bool) {
		unique, repeated := []int32{}, []int32{}
		for place, key := range c.from {
			sharing := c.fromIndex.find(c.from, key.identity)
			if !slices.ContainsFunc(sharing, func(other int32) bool { return needed(c.from[other]) }) {
				continue
			}
			if len(sharing) > 1 {
				repeated = append(repeated, int32(place))
			} else {
				unique = append(unique, int32(place))
			}
		}
		for places := range slices.Chunk(unique, size) {
			if !yield(c.batch(places)) {
				return
			}
		}
		// Strings that share a key stay together: they are all compared with the same target strings
		// before any of them is written.
		if len(repeated) > 0 {
			yield(c.batch(repeated))
		}
	}
}

// mayDiffer reports whether diffKeySnapshots can find a change for a string of the source branch.
func (c branchComparison) mayDiffer(key keyDigest, withRemovals bool) bool {
	if key.removed {
		return withRemovals
	}
	onTarget := c.toIndex.find(c.to, key.identity)
	same, targetRemoved := len(onTarget) > 0, false
	for _, place := range onTarget {
		same = same && c.to[place].content == key.content
		targetRemoved = targetRemoved || c.to[place].removed
	}
	if targetRemoved {
		return true
	}
	// Only what the source branch changed since the base is copied.
	if c.baseSide == branchBaseOnFrom && !key.changedSinceBase() {
		return false
	}
	return !same
}

func (c branchComparison) batch(from []int32) keyBatch {
	to := make([]int32, 0, len(from))
	for _, place := range from {
		to = append(to, c.toIndex.find(c.to, c.from[place].identity)...)
	}
	slices.Sort(to)
	return keyBatch{from: from, to: slices.Compact(to)}
}

// changes lists what merging or syncing a batch would write, from its strings as they were loaded.
// received is as for diffKeySnapshots.
func (c branchComparison) changes(from, to []keySnapshot, received map[string]*branchSettings) []MergeChange {
	return diffKeySnapshots(from, to, c.baseSide, c.branch, c.recordedBase, received)
}

// preview lists what the merge would write.
func (c branchComparison) preview(ctx context.Context, db DB) ([]MergeChange, error) {
	var all keyBatch
	for batch := range c.batches(branchApplyGroup, true) {
		all.from = append(all.from, batch.from...)
		all.to = append(all.to, batch.to...)
	}
	// In the order the branches were read, whatever the batches.
	slices.Sort(all.from)
	slices.Sort(all.to)
	from, err := loadDigestedKeys(ctx, db, c.from, all.from)
	if err != nil {
		return nil, err
	}
	to, err := loadDigestedKeys(ctx, db, c.to, slices.Compact(all.to))
	if err != nil {
		return nil, err
	}
	return c.changes(from, to, nil), nil
}

// loadComparedKeys loads the strings of a batch. It returns errBranchChanged when one is no longer
// as it was compared.
func (c branchComparison) loadComparedKeys(ctx context.Context, db DB, batch keyBatch) (from, to []keySnapshot, err error) {
	if from, err = loadUnchangedKeys(ctx, db, c.from, batch.from); err != nil {
		return nil, nil, err
	}
	to, err = loadUnchangedKeys(ctx, db, c.to, batch.to)
	return from, to, err
}

// loadUnchangedKeys is loadDigestedKeys, and returns errBranchChanged when a string is no longer as its
// digest.
func loadUnchangedKeys(ctx context.Context, db DB, digests []keyDigest, places []int32) ([]keySnapshot, error) {
	keys, err := loadDigestedKeys(ctx, db, digests, places)
	if err != nil {
		return nil, err
	}
	if len(keys) != len(places) {
		return nil, errBranchChanged
	}
	for i, key := range keys {
		if stampDigest(key.stamp) != digests[places[i]].stamp {
			return nil, errBranchChanged
		}
	}
	return keys, nil
}

// loadDigestedKeys loads the strings at places of digests, in that order. One that was deleted since
// is left out.
func loadDigestedKeys(ctx context.Context, db DB, digests []keyDigest, places []int32) ([]keySnapshot, error) {
	keys := make([]keySnapshot, 0, len(places))
	for chunk := range slices.Chunk(places, branchApplyGroup) {
		ids := make([][16]byte, len(chunk))
		for i, place := range chunk {
			ids[i] = digests[place].id
		}
		loaded, err := loadKeySnapshotsByID(ctx, db, ids)
		if err != nil {
			return nil, err
		}
		keys = append(keys, loaded...)
	}
	return keys, nil
}
