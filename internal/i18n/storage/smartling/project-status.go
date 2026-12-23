package smartling

import (
	"context"
	"fmt"
	"strings"
)

// ProjectStatusInput selects the files whose progress is added up.
type ProjectStatusInput struct {
	ProjectID string
	URIMask   string
}

// GetProjectStatus adds up the progress of every matching file for each locale. Smartling has no
// project-level endpoint for this, so it sends one request per file.
func (c *HTTPClient) GetProjectStatus(ctx context.Context, in ProjectStatusInput) ([]LocaleProgress, error) {
	const action = "smartling status"
	if strings.TrimSpace(in.ProjectID) == "" {
		return nil, fmt.Errorf("%s: project id is required", action)
	}
	files, err := c.ListFiles(ctx, FileListInput(in))
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}

	out := make([]LocaleProgress, 0)
	index := map[string]int{}
	for _, file := range files {
		status, err := c.GetFileStatus(ctx, FileStatusInput{ProjectID: in.ProjectID, FileURI: file.FileURI})
		if err != nil {
			return nil, fmt.Errorf("%s: file %q: %w", action, file.FileURI, err)
		}
		for _, progress := range status.LocaleProgress() {
			idx, ok := index[progress.LocaleID]
			if !ok {
				idx = len(out)
				index[progress.LocaleID] = idx
				out = append(out, LocaleProgress{LocaleID: progress.LocaleID})
			}
			out[idx].CompletedStrings += progress.CompletedStrings
			out[idx].TotalStrings += progress.TotalStrings
			out[idx].CompletedWords += progress.CompletedWords
			out[idx].TotalWords += progress.TotalWords
		}
	}
	for idx := range out {
		out[idx] = out[idx].withPercent()
	}
	return out, nil
}
