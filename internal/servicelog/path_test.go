package servicelog

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestIdentifyPath(t *testing.T) {
	const id = "11111111-1111-4111-8111-111111111111"
	for _, tc := range []struct {
		pattern, path string
		want          []any
	}{
		{"/v1/projects/{projectId}/jobs/{jobId}", "/v1/projects/project_" + id + "/jobs/job_" + id, []any{"project_id", "project_" + id, "job_id", "job_" + id}},
		{"/v1/glossaries/{glossaryId}", "/v1/glossaries/" + id, []any{"glossary_id", id}},
		{"/v1/projects/{projectId}/source-files/{fileId}", "/v1/projects/x/source-files/" + id, []any{"source_file_id", id}},
		{"/v1/files/{fileId}/download", "/v1/files/file_" + id + "/download", []any{"stored_file_id", "file_" + id}},
		{"/v1/projects/{projectId}", "/v1/projects/ext:crowdin:secret-launch", nil},
	} {
		t.Run(tc.path, func(t *testing.T) {
			ctx, line := NewLine(t.Context())
			mux := http.NewServeMux()
			mux.HandleFunc(tc.pattern, func(_ http.ResponseWriter, r *http.Request) { IdentifyPath(r) })
			mux.ServeHTTP(httptest.NewRecorder(), httptest.NewRequestWithContext(ctx, http.MethodGet, tc.path, nil))
			require.Equal(t, tc.want, line.Attrs(nil))
		})
	}
}
