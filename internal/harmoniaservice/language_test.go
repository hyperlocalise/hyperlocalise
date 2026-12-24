package harmoniaservice

import (
	"testing"

	pb "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

func TestSetConceptTerms(t *testing.T) {
	concept := &pb.GlossaryConcept{}
	require.NoError(t, setConceptTerms(concept,
		[]byte(`[{"id": "a", "term": "cart", "caseSensitive": true, "includeWordForms": true}]`),
		[]byte(`[{"term": "panier", "forbidden": false}, {"term": "chariot", "forbidden": true}]`)))
	require.Len(t, concept.Sources, 1)
	source := concept.Sources[0]
	require.Equal(t, []any{"a", "cart", true, true}, []any{source.Id, source.Term, source.CaseSensitive, source.IncludeWordForms})
	require.Len(t, concept.Targets, 2)
	require.Equal(t, []any{"chariot", true}, []any{concept.Targets[1].Term, concept.Targets[1].Forbidden})

	untranslated := &pb.GlossaryConcept{}
	require.NoError(t, setConceptTerms(untranslated, []byte(`[{"id": "a", "term": "cart"}]`), nil))
	require.Empty(t, untranslated.Targets)
}
