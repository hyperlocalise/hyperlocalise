package servicelog

import (
	"net/http"
	"regexp"
	"strings"
)

// pathIDs are the route parameters that name a record, and the field each is logged as.
var pathIDs = []struct{ param, field string }{
	{"projectId", "project_id"},
	{"jobId", "job_id"},
	{"glossaryId", "glossary_id"},
	{"memoryId", "memory_id"},
	{"documentId", "document_id"},
	{"screenshotId", "screenshot_id"},
	{"issueId", "issue_id"},
}

// sourceFilePath is in the routes whose fileId is a project's source file. Anywhere else it is a
// stored file.
const sourceFilePath = "/source-files/"

// recordID is the shape of the IDs this platform makes: a UUID, with or without a prefix such as
// "project_". Anything else in a path may be a name, a slug or another system's ID.
var recordID = regexp.MustCompile(`^(?:[a-z]+_)*[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// IdentifyPath is Identify for the records named in the request's path. Call it once the route is
// matched and the caller is known. The IDs are the ones asked for, whether or not they exist or
// the caller may see them. A path value that is not one of this platform's IDs is left out.
func IdentifyPath(r *http.Request) {
	for _, id := range pathIDs {
		identifyPathValue(r, id.param, id.field)
	}
	if strings.Contains(r.Pattern, sourceFilePath) {
		identifyPathValue(r, "fileId", "source_file_id")
	} else {
		identifyPathValue(r, "fileId", "stored_file_id")
	}
}

func identifyPathValue(r *http.Request, param, field string) {
	if value := strings.TrimSpace(r.PathValue(param)); recordID.MatchString(value) {
		Identify(r.Context(), field, value)
	}
}
