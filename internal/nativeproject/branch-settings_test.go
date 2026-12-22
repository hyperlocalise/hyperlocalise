package nativeproject

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestMergeBranchSettings(t *testing.T) {
	settings := func(context string, maxLength int, tags ...string) branchSettings {
		return branchSettings{Context: &context, MaxLength: &maxLength, Tags: tags}
	}
	base := settings("Header", 20, "web", "cart")
	unset := branchSettings{Tags: []string{}}

	for _, tc := range []struct {
		name       string
		base       *branchSettings
		from, to   branchSettings
		preferFrom bool
		want       branchSettings
	}{
		{"only the receiving side changed them", &base, settings("Header", 20, "cart", "web"), settings("Footer", 30, "ios"), true, settings("Footer", 30, "ios")},
		{"only the other side changed them", &base, settings("Footer", 30, "ios"), base, false, settings("Footer", 30, "ios")},
		{"each side changed another one", &base, settings("Header", 30, "web", "cart"), settings("Header", 20, "ios"), false, settings("Header", 30, "ios")},
		{"both changed them, keeping the receiving side", &base, settings("From", 1, "from"), settings("To", 2, "to"), false, settings("To", 2, "to")},
		{"both changed them, taking the other side", &base, settings("From", 1, "from"), settings("To", 2, "to"), true, settings("From", 1, "from")},
		{"the other side cleared them", &base, unset, base, false, unset},
		{"the receiving side cleared them", &base, base, unset, true, unset},
		{"no base, only the receiving side has them", nil, unset, settings("To", 2, "to"), true, settings("To", 2, "to")},
		{"no base, only the other side has them", nil, settings("From", 1, "from"), unset, false, settings("From", 1, "from")},
		{"no base, both have them, keeping the receiving side", nil, settings("From", 1, "from"), settings("To", 2, "to"), false, settings("To", 2, "to")},
		{"no base, both have them, taking the other side", nil, settings("From", 1, "from"), settings("To", 2, "to"), true, settings("From", 1, "from")},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.Equal(t, tc.want, mergeBranchSettings(tc.base, tc.from, tc.to, tc.preferFrom))
		})
	}
}
