// Package evals compares two versions, each a model with its prompt settings, on a project's own
// approved translations. A run translates every string of a test set with both versions, the way a
// file translation job would, checks the answers, and has a third model pick the better one
// without knowing which version wrote it.
//
// go-svc creates the runs (apps/go-svc/evals.go) and apps/eval-lambda works through them. See
// docs/adr/2026-12-25-eval-service-design.md.
package evals

import (
	"encoding/json"
	"errors"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
)

// Run statuses.
const (
	RunPreparing = "preparing"
	RunRunning   = "running"
	RunDone      = "done"
	RunFailed    = "failed"
	RunCancelled = "cancelled"
)

// Why a run failed, or why strings could not be compared. Model errors keep the translator's
// codes, and AI switched off keeps aipolicy.CodeDisabled.
const (
	CodeQueueUnavailable = "queue_unavailable"
	CodePrepareFailed    = "prepare_failed"
	CodePrepareTimedOut  = "prepare_timed_out"
	CodeStalled          = "stalled"
	CodeCallLimit        = "call_limit_reached"
	CodeNoAnswer         = "no_answer"
	CodeJudgeUnreadable  = "judge_unreadable"
	// CodeEngineUnavailable means that the workspace has no key for the engine, or may not use it.
	CodeEngineUnavailable = "engine_unavailable"
	CodeEngineLanguage    = "model_language_unsupported"
)

// Winner of a pair.
const (
	Baseline  = "baseline"
	Candidate = "candidate"
	Tie       = "tie"
)

// What decided a pair.
const (
	ByChecks    = "checks"
	ByIdentical = "identical"
	ByJudge     = "judge"
)

const (
	// ChunkSize is how many strings one Lambda invocation compares.
	ChunkSize = 20
	// MaxExamples is the most similar translations a version may send with a string.
	MaxExamples = 10
	// CallsPerString is one translation by each version, and the judge asked twice.
	CallsPerString = 4
)

// Version is a model with its prompt settings.
type Version struct {
	ID           string
	Model        string
	BasePrompt   string
	Instructions string
	ExampleCount int
}

// RunContext is the project's part of the prompt. It is read once for a run, so that both versions
// get the same.
type RunContext struct {
	Prompt              promptctx.SandboxContext `json:"prompt"`
	PlaceholderPatterns []string                 `json:"placeholderPatterns"`
	StrictTerminology   bool                     `json:"strictTerminology"`
}

// Answer is what one version made of a string.
type Answer struct {
	Text string `json:"text"`
	// Status is a file translation job's for the same answer (promptctx.SegmentAccepted and the
	// others). Anything but accepted broke a fixed check.
	Status      string `json:"status"`
	FailureCode string `json:"failureCode,omitempty"`
	// Similarity is how close the text is to the approved translation, 0 to 100.
	Similarity int `json:"similarity"`
}

func (a Answer) passed() bool { return a.Status == promptctx.SegmentAccepted }

// Usage is what calls to a model took.
type Usage struct {
	Calls        int   `json:"calls"`
	InputTokens  int   `json:"inputTokens"`
	OutputTokens int   `json:"outputTokens"`
	Milliseconds int64 `json:"milliseconds"`
}

func (u Usage) plus(other Usage) Usage {
	return Usage{
		Calls:        u.Calls + other.Calls,
		InputTokens:  u.InputTokens + other.InputTokens,
		OutputTokens: u.OutputTokens + other.OutputTokens,
		Milliseconds: u.Milliseconds + other.Milliseconds,
	}
}

// ChunkUsage is the usage of each version and of the judge.
type ChunkUsage struct {
	Baseline  Usage `json:"baseline"`
	Candidate Usage `json:"candidate"`
	Judge     Usage `json:"judge"`
}

func (u ChunkUsage) plus(other ChunkUsage) ChunkUsage {
	return ChunkUsage{
		Baseline:  u.Baseline.plus(other.Baseline),
		Candidate: u.Candidate.plus(other.Candidate),
		Judge:     u.Judge.plus(other.Judge),
	}
}

// ModelProvider is the first part of an AI Gateway model name, such as "openai".
func ModelProvider(model string) string {
	provider, _, _ := strings.Cut(model, "/")
	return strings.ToLower(provider)
}

// MessageVersion is the only message version the Lambda reads.
const MessageVersion = 1

// Kinds of message on the eval queue.
const (
	KindPrepare = "prepare"
	KindChunk   = "chunk"
)

// ErrInvalidMessage is returned for a message the Lambda cannot act on. It is never retried.
var ErrInvalidMessage = errors.New("invalid eval message")

// Message asks for a run to be prepared, or for one of its chunks to be compared.
type Message struct {
	Version int    `json:"version"`
	Kind    string `json:"kind"`
	RunID   string `json:"runId"`
	ChunkID string `json:"chunkId,omitempty"`
}

// Decode reads a message's JSON body.
func Decode(body string) (Message, error) {
	var message Message
	if err := json.Unmarshal([]byte(body), &message); err != nil || message.Version != MessageVersion || message.RunID == "" {
		return Message{}, ErrInvalidMessage
	}
	if message.Kind != KindPrepare && (message.Kind != KindChunk || message.ChunkID == "") {
		return Message{}, ErrInvalidMessage
	}
	return message, nil
}

// Encode is the message's JSON body.
func (m Message) Encode() (string, error) {
	m.Version = MessageVersion
	body, err := json.Marshal(m)
	return string(body), err
}
