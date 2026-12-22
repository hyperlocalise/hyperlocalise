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

func TestPriorityOnlyAppliesToTextTheHigherTermMatches(t *testing.T) {
	concept := func(glossaryID, source, target string, caseSensitive, exactFormOnly bool) Concept {
		return Concept{ConceptID: glossaryID, GlossaryID: glossaryID, GlossaryName: glossaryID, Translatable: true, Terms: []ConceptTerm{
			{ID: glossaryID + "-en", Locale: "en", Term: source, Status: "preferred", CaseSensitive: caseSensitive, ExactFormOnly: exactFormOnly},
			{ID: glossaryID + "-fr", Locale: "fr", Term: target, Status: "preferred"},
		}}
	}
	priority := map[string]int{"brand": 0, "food": 1}
	targets := func(brand, food Concept, text string) []string {
		out := []string{}
		for _, pair := range FlattenConceptPairs([]Concept{food, brand}, "en", []string{"fr"}, priority) {
			if pair.AppliesTo(text) {
				out = append(out, pair.TargetTerm)
			}
		}
		return out
	}
	brand, food := concept("brand", "Apple", "Apple", true, false), concept("food", "apple", "pomme", false, false)
	require.Equal(t, []string{"pomme"}, targets(brand, food, "Eat an apple"))
	require.Equal(t, []string{"Apple"}, targets(brand, food, "Buy an Apple"))
	exact := concept("brand", "apple", "Pomme", false, true)
	require.Equal(t, []string{"pomme"}, targets(exact, food, "Eat two apples"))
	require.Equal(t, []string{"Pomme"}, targets(exact, food, "Eat an apple"))
	// A higher-priority term that matches everything replaces the lower one.
	broad := concept("brand", "Apple", "Apple", false, false)
	require.Len(t, FlattenConceptPairs([]Concept{broad, food}, "en", []string{"fr"}, priority), 1)
	// Applying priority again, as capped loading does, changes nothing.
	once := FlattenConceptPairs([]Concept{brand, food}, "en", []string{"fr"}, priority)
	require.Equal(t, once, dropOverriddenPairs(once, priority))
}

func TestExactFormOnlyTermsIgnoreWordForms(t *testing.T) {
	require.True(t, SourceContainsTerm("All refunds", "refund", false, false))
	require.False(t, SourceContainsTerm("All refunds", "refund", false, true))
	require.True(t, SourceContainsTerm("One Refund", "refund", false, true))
}

func TestFlattenConceptPairsBansForbiddenTermsWhateverTheirStatus(t *testing.T) {
	flatten := func(terms ...ConceptTerm) []string {
		concept := Concept{ConceptID: "cart", GlossaryID: "brand", Translatable: true, Terms: append([]ConceptTerm{
			{ID: "en", Locale: "en", Term: "cart", Status: "preferred"},
		}, terms...)}
		out := []string{}
		for _, pair := range FlattenConceptPairs([]Concept{concept}, "en", []string{"fr"}, nil) {
			verdict := "use "
			if pair.Forbidden {
				verdict = "ban "
			}
			out = append(out, verdict+pair.TargetTerm)
		}
		return out
	}
	for _, status := range []string{"preferred", "admitted", "draft"} {
		banned := ConceptTerm{ID: "banned", Locale: "fr", Term: "chariot", Status: status, Forbidden: true}
		usable := ConceptTerm{ID: "usable", Locale: "fr", Term: "panier", Status: "admitted"}
		require.ElementsMatch(t, []string{"use panier", "ban chariot"}, flatten(banned, usable), status)
		require.Equal(t, []string{"ban chariot"}, flatten(banned), status)
	}
}
