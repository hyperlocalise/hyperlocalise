package nativeproject

import "slices"

// branchSettings are the settings of a string that a merge or sync carries over with its source
// text. As project_branch_synced_keys.settings they are the ones the branch and its parent last
// agreed on.
type branchSettings struct {
	Context   *string  `json:"context"`
	MaxLength *int     `json:"maxLength"`
	Tags      []string `json:"tags"`
}

func (k keySnapshot) settings() branchSettings {
	return branchSettings{Context: k.context, MaxLength: k.maxLength, Tags: k.tags}
}

// mergeBranchSettings picks each setting for the receiving side (to): the from side's when only
// that side changed it since the base, its own when only it did, and when both did, the from
// side's if preferFrom.
//
// Without a recorded base, both sides count as having started with nothing set. So a setting that
// only one side has is kept, and two different ones count as changed on both sides. A setting that
// one side cleared can come back, but none is lost unnoticed.
func mergeBranchSettings(base *branchSettings, from, to branchSettings, preferFrom bool) branchSettings {
	if base == nil {
		base = &branchSettings{}
	}
	merged := to
	if takesFrom(equalPointers(from.Context, base.Context), equalPointers(to.Context, base.Context), preferFrom) {
		merged.Context = from.Context
	}
	if takesFrom(equalPointers(from.MaxLength, base.MaxLength), equalPointers(to.MaxLength, base.MaxLength), preferFrom) {
		merged.MaxLength = from.MaxLength
	}
	if takesFrom(equalTags(from.Tags, base.Tags), equalTags(to.Tags, base.Tags), preferFrom) {
		merged.Tags = from.Tags
	}
	if merged.Tags == nil {
		merged.Tags = []string{}
	}
	return merged
}

func (s branchSettings) equal(other branchSettings) bool {
	return equalPointers(s.Context, other.Context) && equalPointers(s.MaxLength, other.MaxLength) && equalTags(s.Tags, other.Tags)
}

func takesFrom(fromKept, toKept, preferFrom bool) bool {
	return !fromKept && (toKept || preferFrom)
}

func equalPointers[T comparable](a, b *T) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

// equalTags compares tags without their order, which means nothing.
func equalTags(a, b []string) bool {
	return slices.Equal(slices.Sorted(slices.Values(a)), slices.Sorted(slices.Values(b)))
}
