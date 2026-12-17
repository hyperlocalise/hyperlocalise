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
