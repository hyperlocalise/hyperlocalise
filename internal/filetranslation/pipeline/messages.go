// Package pipeline holds what the file translation Lambdas share: the messages they send each
// other, the run's lease, and the queries the sweeper runs. See the "Architecture: file
// translation at scale" document in Linear.
package pipeline

import (
	"encoding/json"
	"errors"
	"strings"
)

// MessageVersion is the only message version the Lambdas read. The web app's
// file-translation-pipeline-start.ts sends the prepare message with the same shape.
const MessageVersion = 1

// ErrInvalidMessage is returned for a message no Lambda can act on. It is never retried.
var ErrInvalidMessage = errors.New("invalid file translation message")

// PrepareMessage starts a job: the prepare Lambda claims it for RunID, reads the file and plans
// its chunks.
type PrepareMessage struct {
	Version int    `json:"version"`
	JobID   string `json:"jobId"`
	RunID   string `json:"runId"`
	// Metered leaves the job's AI charge to the billing service. The web app reads the workspace's
	// feature flag once, when it starts the job.
	Metered bool `json:"metered,omitempty"`
	// TargetLocales limits the run to some of the job's languages, for a retry of the ones that
	// did not finish. Empty runs them all.
	TargetLocales []string `json:"targetLocales,omitempty"`
	// LocaleModels is the model of each language, as the AI Gateway names it. The web app works
	// them out from the job's pick and the workspace's settings when the job starts. A language
	// without one uses the Lambda's default model.
	LocaleModels map[string]string `json:"localeModels,omitempty"`
}

// ChunkMessage asks for one chunk to be translated. The field keeps its first name,
// workflowRunId, so messages already queued still read.
type ChunkMessage struct {
	Version int    `json:"version"`
	JobID   string `json:"jobId"`
	ChunkID string `json:"chunkId"`
	RunID   string `json:"workflowRunId"`
}

// FinishMessage asks for a job whose chunks have all settled to be finished. For a job that still
// translates, it asks for the strings finished so far to be saved to the project.
type FinishMessage struct {
	Version int    `json:"version"`
	JobID   string `json:"jobId"`
	RunID   string `json:"runId"`
}

func DecodePrepare(body string) (PrepareMessage, error) {
	var message PrepareMessage
	if err := json.Unmarshal([]byte(body), &message); err != nil ||
		message.Version != MessageVersion || blank(message.JobID) || blank(message.RunID) {
		return PrepareMessage{}, ErrInvalidMessage
	}
	return message, nil
}

func DecodeChunk(body string) (ChunkMessage, error) {
	var message ChunkMessage
	if err := json.Unmarshal([]byte(body), &message); err != nil ||
		message.Version != MessageVersion || blank(message.JobID) || blank(message.ChunkID) ||
		blank(message.RunID) {
		return ChunkMessage{}, ErrInvalidMessage
	}
	return message, nil
}

func DecodeFinish(body string) (FinishMessage, error) {
	var message FinishMessage
	if err := json.Unmarshal([]byte(body), &message); err != nil ||
		message.Version != MessageVersion || blank(message.JobID) || blank(message.RunID) {
		return FinishMessage{}, ErrInvalidMessage
	}
	return message, nil
}

// Encode returns a message's JSON body with the current version set.
func Encode[T PrepareMessage | ChunkMessage | FinishMessage](message T) (string, error) {
	switch m := any(&message).(type) {
	case *PrepareMessage:
		m.Version = MessageVersion
	case *ChunkMessage:
		m.Version = MessageVersion
	case *FinishMessage:
		m.Version = MessageVersion
	}
	body, err := json.Marshal(message)
	if err != nil {
		return "", err
	}
	return string(body), nil
}

func blank(value string) bool {
	return strings.TrimSpace(value) == ""
}
