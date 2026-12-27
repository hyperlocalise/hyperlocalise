package pipeline

// Run statuses, in the order a run moves through them.
const (
	RunPreparing   = "preparing"
	RunTranslating = "translating"
	RunFinishing   = "finishing"
	RunDone        = "done"
	RunFailed      = "failed"
	RunCancelled   = "cancelled"
)

// HoldsLease reports whether a message still speaks for its job: the run and the job both belong
// to the message's run, the job is running, and the run is in the status the step expects. A
// retried or cancelled job's late messages then change nothing.
func HoldsLease(runID, runStatus, jobStatus, jobRunID, messageRunID, wantRunStatus string) bool {
	if runID != messageRunID || runStatus != wantRunStatus {
		return false
	}
	if jobStatus != "running" {
		return false
	}
	return jobRunID == messageRunID
}

// FinishLockPrefix and a job's ID name the advisory lock (hashtextextended with seed 0) that the
// finish Lambda holds while it saves the job's translations. It may go on for minutes after the job
// was cancelled or marked as failed.
const FinishLockPrefix = "file_translation_finish:"
