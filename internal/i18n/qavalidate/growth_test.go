package qavalidate

import (
	"context"
	"fmt"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testgrowth"
	"github.com/stretchr/testify/require"
)

// Eight times the strings with eight times the glossary must take about eight times as long: the
// checks of one string may not look at every term.
func TestQAChecksTakeTimeInProportionToTheProject(t *testing.T) {
	testgrowth.Require(t, 500, func(size int) func() {
		policy := benchPolicy()
		for i := range size {
			policy.GlossaryTerms = append(policy.GlossaryTerms, GlossaryTerm{
				SourceTerm: fmt.Sprintf("product%d name", i), TargetTerm: fmt.Sprintf("produit%d", i), TargetLocale: "fr-FR",
			})
		}
		segments := benchSegments(size)
		return func() {
			report, err := ValidateBatch(context.Background(), segments, policy)
			require.NoError(t, err)
			require.Len(t, report.Results, size)
		}
	})
}
