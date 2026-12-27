package nativeproject

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

var (
	diffBranchedAt = time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	diffBefore     = diffBranchedAt.Add(-time.Hour)
	diffAfter      = diffBranchedAt.Add(time.Hour)
)

func diffKey(key string, edit ...func(*keySnapshot)) keySnapshot {
	path := "en.json"
	snap := keySnapshot{
		id: key, key: key, sourcePath: &path, sourceText: "Hello",
		createdAt: diffBefore, updatedAt: diffBefore,
	}
	for _, change := range edit {
		change(&snap)
	}
	return snap
}

func withBase(text string) func(*keySnapshot) {
	return func(k *keySnapshot) { k.baseSourceText = &text }
}

func withSource(text string) func(*keySnapshot) {
	return func(k *keySnapshot) { k.sourceText = text }
}

func removedAt(at time.Time) func(*keySnapshot) {
	return func(k *keySnapshot) { k.isHidden, k.hiddenBySyncAt = true, &at }
}

func hiddenByHand(k *keySnapshot) { k.isHidden = true }

func createdAt(at time.Time) func(*keySnapshot) {
	return func(k *keySnapshot) { k.createdAt = at }
}

func TestDiffKeySnapshotsRemovedStrings(t *testing.T) {
	// Another string from the branch point, as a branch that recorded its base has.
	kept := diffKey("kept", withBase("Hello"))
	tests := []struct {
		name string
		from *keySnapshot
		to   *keySnapshot
		side branchBaseSide
		want string
	}{
		{"an upload to the branch hid it", new(diffKey("k", withBase("Hello"), removedAt(diffAfter))), new(diffKey("k")), branchBaseOnFrom, "removed"},
		{"an upload to the branch deleted it", nil, new(diffKey("k")), branchBaseOnFrom, "removed"},
		{"removed on the branch after a sync brought it", new(diffKey("k", withBase("Hello"), removedAt(diffAfter))), new(diffKey("k", createdAt(diffAfter))), branchBaseOnFrom, "removed"},
		{"the parent added it after the branch point", nil, new(diffKey("k", createdAt(diffAfter))), branchBaseOnFrom, ""},
		{"the parent already hides it", new(diffKey("k", withBase("Hello"), removedAt(diffAfter))), new(diffKey("k", hiddenByHand)), branchBaseOnFrom, ""},
		{"it was removed before the branch point and the parent has it back", new(diffKey("k", withBase("Hello"), removedAt(diffBefore))), new(diffKey("k")), branchBaseOnFrom, ""},
		{"added and removed on the branch", new(diffKey("k", removedAt(diffAfter))), nil, branchBaseOnFrom, ""},
		{"hidden by hand on the branch", new(diffKey("k", withBase("Hello"), hiddenByHand)), new(diffKey("k")), branchBaseOnFrom, ""},
		{"removed on the branch, merged into another branch", new(diffKey("k", withBase("Hello"), removedAt(diffAfter))), new(diffKey("k")), branchBaseNone, ""},

		{"the parent removed it and the branch left it alone", new(diffKey("k", withBase("Hello"))), new(diffKey("k", removedAt(diffAfter))), branchBaseOnFrom, ""},
		{"the parent removed it and the branch changed it", new(diffKey("k", withBase("Hello"), withSource("Hi"))), new(diffKey("k", removedAt(diffAfter))), branchBaseOnFrom, "conflicted"},
		{"the branch brought back a string removed before it", new(diffKey("k", withBase("Hello"))), new(diffKey("k", removedAt(diffBefore))), branchBaseOnFrom, "added"},

		{"a sync does not add a string the parent removed", new(diffKey("k", createdAt(diffAfter), removedAt(diffAfter))), nil, branchBaseOnTo, ""},
		{"a sync updates a string the branch removed", new(diffKey("k", withSource("Hi"))), new(diffKey("k", withBase("Hello"), removedAt(diffAfter))), branchBaseOnTo, "changed"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			from, to := []keySnapshot{kept}, []keySnapshot{kept}
			if tt.from != nil {
				from = append(from, *tt.from)
			}
			if tt.to != nil {
				to = append(to, *tt.to)
			}
			changes := diffAllKeySnapshots(from, to, tt.side, branchRow{CreatedAt: diffBranchedAt}, nil)
			if tt.want == "" {
				require.Empty(t, changes)
				return
			}
			require.Len(t, changes, 1)
			require.Equal(t, "k", changes[0].Key)
			require.Equal(t, tt.want, changes[0].Kind)
		})
	}
}
