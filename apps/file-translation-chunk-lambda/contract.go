package main

import (
	"encoding/json"
	"errors"
	"strings"
)

// chunkMessageVersion is the only message version this worker reads. The web app's
// file-translation-pipeline.ts and this worker send the same shape.
const chunkMessageVersion = 1

// chunkMessage asks for one chunk of a file translation job to be translated. It carries only
// IDs: the strings, the prompt and the model are read from Postgres.
type chunkMessage struct {
	Version       int    `json:"version"`
	JobID         string `json:"jobId"`
	ChunkID       string `json:"chunkId"`
	WorkflowRunID string `json:"workflowRunId"`
}

var errInvalidChunkMessage = errors.New("invalid file translation chunk message")

func decodeChunkMessage(body string) (chunkMessage, error) {
	var message chunkMessage
	if err := json.Unmarshal([]byte(body), &message); err != nil {
		return chunkMessage{}, errInvalidChunkMessage
	}
	if message.Version != chunkMessageVersion ||
		strings.TrimSpace(message.JobID) == "" ||
		strings.TrimSpace(message.ChunkID) == "" ||
		strings.TrimSpace(message.WorkflowRunID) == "" {
		return chunkMessage{}, errInvalidChunkMessage
	}
	return message, nil
}

func encodeChunkMessage(message chunkMessage) (string, error) {
	message.Version = chunkMessageVersion
	body, err := json.Marshal(message)
	if err != nil {
		return "", err
	}
	return string(body), nil
}
