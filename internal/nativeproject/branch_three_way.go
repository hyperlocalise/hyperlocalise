package nativeproject

// Branch merge and sync compare each value (a key's source text, or one locale's translation)
// three ways: the side being copied ("from"), the side receiving it ("to") and the base, the
// value both sides last agreed on (the branch point, or the branch's last sync from its parent).
// Only a value that changed on the from side alone is copied; one changed on both sides to
// different values is a conflict, so the receiving side's newer work is never silently lost.
//
// Keep in step with decideBranchValue in
// apps/hyperlocalise-web/src/lib/projects/branches/branch-three-way.ts. Both run the cases in
// testdata/branch-three-way-cases.json.

// Decisions for one value.
const (
	BranchValueSkip     = "skip"
	BranchValueApply    = "apply"
	BranchValueConflict = "conflict"
)

// BranchValue is one side's value. A translation has a status; a source text does not.
type BranchValue struct {
	Text   string `json:"text"`
	Status string `json:"status"`
}

// BranchBase is the value both sides last agreed on. Known is false when no base was recorded
// (a branch made before bases were kept): then a side counts as changed when it was written
// after the branch point.
type BranchBase struct {
	Known bool         `json:"known"`
	Value *BranchValue `json:"value"`
}

// BranchSide is one side's current value; nil Value means the side has none.
type BranchSide struct {
	Value           *BranchValue `json:"value"`
	UpdatedAfterCut bool         `json:"updatedAfterCut"`
}

func branchValuesEqual(left, right *BranchValue) bool {
	if left == nil || right == nil {
		return left == nil && right == nil
	}
	return left.Text == right.Text && left.Status == right.Status
}

func branchSideChanged(base BranchBase, side BranchSide) bool {
	if base.Known {
		return !branchValuesEqual(side.Value, base.Value)
	}
	return side.UpdatedAfterCut
}

// DecideBranchValue says what to do with one value when copying from onto to. A value the from
// side removed is never removed from the to side.
func DecideBranchValue(base BranchBase, from, to BranchSide) string {
	if branchValuesEqual(from.Value, to.Value) || from.Value == nil {
		return BranchValueSkip
	}
	if !branchSideChanged(base, from) {
		return BranchValueSkip
	}
	if !branchSideChanged(base, to) {
		return BranchValueApply
	}
	return BranchValueConflict
}
