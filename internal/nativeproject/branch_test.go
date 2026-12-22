package nativeproject

import (
	"slices"
	"strings"
	"testing"
)

func TestValidBranchName(t *testing.T) {
	t.Parallel()
	for _, name := range []string{"main", "feature-checkout", "release/ios", "a", "a.b_c"} {
		if !ValidBranchName(name) {
			t.Fatalf("expected %q to be valid", name)
		}
	}
	for _, name := range []string{"", "-main", "main-", "a//b", ".hidden", "has space", stringsRepeat()} {
		if ValidBranchName(name) {
			t.Fatalf("expected %q to be invalid", name)
		}
	}
	if got := NormalizeBranchName("  /feature/ios/ "); got != "feature/ios" {
		t.Fatalf("NormalizeBranchName = %q", got)
	}
}

func stringsRepeat() string {
	return "a" + string(make([]byte, branchNameMax))
}

func TestBranchTitleLength(t *testing.T) {
	t.Parallel()
	if err := validateBranchTitle(nil); err != nil {
		t.Fatal(err)
	}
	ok := "Checkout"
	if err := validateBranchTitle(&ok); err != nil {
		t.Fatal(err)
	}
	long := strings.Repeat("a", branchTitleMax+1)
	code, isBranchErr := AsError(validateBranchTitle(&long))
	if !isBranchErr || code != "invalid_branch_title" {
		t.Fatalf("validateBranchTitle = %v, %v", code, isBranchErr)
	}
	spaces := "   "
	if err := validateBranchTitle(trimmedTitle(&spaces)); err != nil {
		t.Fatal(err)
	}
}

func TestResolveBranchName(t *testing.T) {
	t.Parallel()

	cases := []struct {
		in, want string
	}{
		{"", DefaultBranchName},
		{"  ", DefaultBranchName},
		{"main", "main"},
		{" feature/ios ", "feature/ios"},
	}
	for _, tc := range cases {
		if got := ResolveBranchName(tc.in); got != tc.want {
			t.Fatalf("ResolveBranchName(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestPositionsWithAdded(t *testing.T) {
	t.Parallel()
	keys := func(names ...string) []positionedKey {
		out := []positionedKey{}
		for i, name := range names {
			out = append(out, positionedKey{id: name, key: name, position: i + 1})
		}
		return out
	}
	for _, tc := range []struct {
		name           string
		source, target []positionedKey
		added          map[string]string
		want           []positionedKey
	}{
		{
			name: "between two strings", source: keys("a", "new", "b"), target: keys("a", "b"),
			added: map[string]string{"new": "n"},
			want:  []positionedKey{{"n", "new", 2}, {"b", "b", 3}},
		},
		{
			name: "before the first string", source: keys("new", "a"), target: keys("a"),
			added: map[string]string{"new": "n"},
			want:  []positionedKey{{"n", "new", 1}, {"a", "a", 2}},
		},
		{
			name: "into a gap, moving nothing", source: keys("a", "new", "b"),
			target: []positionedKey{{"a", "a", 1}, {"b", "b", 5}},
			added:  map[string]string{"new": "n"},
			want:   []positionedKey{{"n", "new", 2}},
		},
		{
			name: "next to a string only the target has", source: keys("a", "new"), target: keys("a", "own"),
			added: map[string]string{"new": "n"},
			want:  []positionedKey{{"n", "new", 2}, {"own", "own", 3}},
		},
		{
			name: "after a string the target lacks", source: keys("a", "gone", "new"), target: keys("a"),
			added: map[string]string{"new": "n"},
			want:  []positionedKey{{"n", "new", 2}},
		},
		{
			name: "a new file", source: keys("b", "a"), target: nil,
			added: map[string]string{"a": "1", "b": "2"},
			want:  []positionedKey{{"2", "b", 1}, {"1", "a", 2}},
		},
		{
			name: "without a place on the source", source: keys("a"), target: keys("a"),
			added: map[string]string{"new": "n"},
			want:  []positionedKey{},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			if got := positionsWithAdded(tc.source, tc.target, tc.added); !slices.Equal(got, tc.want) {
				t.Fatalf("positions = %v, want %v", got, tc.want)
			}
		})
	}
}

func TestPositionedSnapshots(t *testing.T) {
	t.Parallel()
	path, other := "guide.md", "other.md"
	at := func(position int) *int { return &position }
	got := positionedSnapshots([]keySnapshot{
		{id: "1", key: "last", sourcePath: &path, position: at(3)},
		{id: "2", key: "elsewhere", sourcePath: &other, position: at(1)},
		{id: "3", key: "unplaced", sourcePath: &path},
		{id: "4", key: "no file", position: at(1)},
		{id: "5", key: "tie b", sourcePath: &path, position: at(2)},
		{id: "6", key: "tie a", sourcePath: &path, position: at(2)},
	}, path)
	want := []positionedKey{{"6", "tie a", 2}, {"5", "tie b", 2}, {"1", "last", 3}}
	if !slices.Equal(got, want) {
		t.Fatalf("positions = %v, want %v", got, want)
	}
}
