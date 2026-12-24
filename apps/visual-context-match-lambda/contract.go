package main

import (
	"encoding/json"
	"errors"

	"github.com/google/uuid"
)

const messageKindVideoScan = "video_scan"

// visualContextMatchMessage matches the go-svc producer in
// apps/go-svc/visual-context-match-publisher.go. The process row is the source
// of truth; the message only carries its ID.
//
// Version 1 matches a screenshot. Version 2 names its kind; the only one is a video scan,
// whose row is in project_visual_context_video_scans.
type visualContextMatchMessage struct {
	SchemaVersion int    `json:"schemaVersion"`
	Kind          string `json:"kind,omitempty"`
	ProcessID     string `json:"processId"`
}

func decodeVisualContextMatchMessage(body string) (visualContextMatchMessage, error) {
	var message visualContextMatchMessage
	if err := json.Unmarshal([]byte(body), &message); err != nil {
		return message, errors.New("invalid visual context match message")
	}
	screenshot := message.SchemaVersion == 1
	videoScan := message.SchemaVersion == 2 && message.Kind == messageKindVideoScan
	if !screenshot && !videoScan {
		return message, errors.New("unsupported visual context match message")
	}
	if _, err := uuid.Parse(message.ProcessID); err != nil {
		return message, errors.New("invalid visual context match process id")
	}
	return message, nil
}
