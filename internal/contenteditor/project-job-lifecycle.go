package contenteditor

import "time"

const (
	// JobFollowUpTimeout bounds what is recorded after a job action is committed.
	JobFollowUpTimeout = 10 * time.Second
)
