package nativeproject

import (
	"encoding/json"
	"os"
	"testing"

	"github.com/stretchr/testify/require"
)

// The same cases run against decideBranchValue in the web app, so the two can't drift.
func TestDecideBranchValueSharedCases(t *testing.T) {
	raw, err := os.ReadFile("testdata/branch-three-way-cases.json")
	require.NoError(t, err)
	var cases []struct {
		Name   string     `json:"name"`
		Base   BranchBase `json:"base"`
		From   BranchSide `json:"from"`
		To     BranchSide `json:"to"`
		Expect string     `json:"expect"`
	}
	require.NoError(t, json.Unmarshal(raw, &cases))
	require.NotEmpty(t, cases)
	for _, tc := range cases {
		t.Run(tc.Name, func(t *testing.T) {
			require.Equal(t, tc.Expect, DecideBranchValue(tc.Base, tc.From, tc.To))
		})
	}
}
