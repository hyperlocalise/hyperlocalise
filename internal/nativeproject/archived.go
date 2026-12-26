package nativeproject

import (
	"context"
	"fmt"
)

// ArchivedCode is the error code of an upload or a new job refused because its project is archived.
const ArchivedCode = "project_archived"

// ArchivedMessage tells the person what to do about ArchivedCode.
const ArchivedMessage = "This project is archived. Restore it to upload files or create jobs."

// AssertNotArchived refuses an archived native project with ArchivedCode. A project of another TMS
// is inactive for that TMS's own reasons, so it passes.
//
// Keep in step with projectIsArchived in the web app's archived-project.ts.
func AssertNotArchived(ctx context.Context, db DB, projectID string) error {
	var archived bool
	if err := db.QueryRow(ctx, `
		select exists(select 1 from projects where id = $1 and source = 'native' and not is_active)`,
		projectID).Scan(&archived); err != nil {
		return fmt.Errorf("check project is not archived: %w", err)
	}
	if archived {
		return &Error{Code: ArchivedCode}
	}
	return nil
}
