package translationfileparser

import (
	"fmt"
	"runtime"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// Writing a large YAML file must not hold every event of the file, as the published yaml.v3 does:
// go.mod replaces it with third_party/yaml.v3.
func TestMarshalYAMLMemoryPerString(t *testing.T) {
	const (
		stringCount = 50_000
		// About 1,000 with our copy of yaml.v3 and 4,200 with the published one.
		maxBytesPerString = 2_200
	)
	var template strings.Builder
	for i := range stringCount {
		fmt.Fprintf(&template, "key_%d: Some interface text number %d\n", i, i)
	}
	content := []byte(template.String())

	var before, after runtime.MemStats
	runtime.ReadMemStats(&before)
	_, err := MarshalYAML(content, nil)
	runtime.ReadMemStats(&after)
	require.NoError(t, err)

	perString := (after.TotalAlloc - before.TotalAlloc) / stringCount
	t.Logf("%d bytes allocated per string", perString)
	require.LessOrEqual(t, perString, uint64(maxBytesPerString))
}
