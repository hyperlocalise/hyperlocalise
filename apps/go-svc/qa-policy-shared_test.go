package main

import (
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/qapolicy"
	"github.com/stretchr/testify/require"
)

// The shared QA policy validation (internal/qapolicy) keeps its own copy of the MQM severities
// and dimensions; this keeps it in step with go-svc's scoring catalogue.
func TestQaPolicySharedCatalogueMatchesMqm(t *testing.T) {
	require.Len(t, qapolicy.MQMSeverities, len(qaMqmWeights))
	for severity := range qaMqmWeights {
		require.Contains(t, qapolicy.MQMSeverities, severity)
	}
	require.Len(t, qapolicy.MQMDimensions, len(qaMqmSubcategoriesByDimension))
	for dimension := range qaMqmSubcategoriesByDimension {
		require.Contains(t, qapolicy.MQMDimensions, dimension)
	}
}
