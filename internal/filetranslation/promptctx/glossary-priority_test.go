package promptctx

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestFlattenConceptPairsKeepsTheHigherPriorityGlossary(t *testing.T) {
	concept := func(glossaryID, source, target string) Concept {
		return Concept{ConceptID: glossaryID + source, GlossaryID: glossaryID, GlossaryName: glossaryID, Translatable: true, Terms: []ConceptTerm{
			{ID: glossaryID + source + "-en", Locale: "en", Term: source, Status: "preferred"},
			{ID: glossaryID + source + "-fr", Locale: "fr", Term: target, Status: "preferred"},
		}}
	}
	concepts := []Concept{concept("brand", "cart", "Chariot"), concept("legal", "Cart", "Panier"), concept("brand", "Tax", "Taxe")}
	targets := func(priority map[string]int) []string {
		out := []string{}
		for _, pair := range FlattenConceptPairs(concepts, "en", []string{"fr"}, priority) {
			out = append(out, pair.TargetTerm)
		}
		return out
	}
	require.Equal(t, []string{"Panier", "Taxe"}, targets(map[string]int{"legal": 0, "brand": 1}))
	require.ElementsMatch(t, []string{"Panier", "Chariot", "Taxe"}, targets(map[string]int{"legal": 0, "brand": 0}))
}

func TestExactFormOnlyTermsIgnoreWordForms(t *testing.T) {
	require.True(t, SourceContainsTerm("All refunds", "refund", false, false))
	require.False(t, SourceContainsTerm("All refunds", "refund", false, true))
	require.True(t, SourceContainsTerm("One Refund", "refund", false, true))
}
