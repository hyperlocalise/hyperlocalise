package storedfile

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestKeyAndJobOutputID(t *testing.T) {
	project := "proj 1"
	require.Equal(t, "organizations/org_1/projects/proj_1/files/file_1/a_b.txt", Key("org_1", &project, "file_1", "a/b.txt"))
	require.Equal(t, "organizations/org_1/workspace/files/file_1/a.txt", Key("org_1", nil, "file_1", "a.txt"))
	require.Equal(t, JobOutputID("job", "run", "fr-FR"), JobOutputID("job", "run", "fr-FR"))
	require.NotEqual(t, JobOutputID("job", "run", "fr-FR"), JobOutputID("job", "run2", "fr-FR"))
	require.Regexp(t, `^file_[0-9a-f-]{36}$`, JobOutputID("job", "run", "fr-FR"))
	require.Equal(t, DownloadMaxTTL, DownloadTTL(24*time.Hour))
}
