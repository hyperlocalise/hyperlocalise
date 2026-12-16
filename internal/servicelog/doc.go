// Package servicelog is the log format go-svc and public-api share: JSON lines with Datadog
// correlation fields, and one access line per request.
//
// Handlers add facts to the access line with Note, Fail and NoteCode. Never pass customer text,
// search queries, file contents, source paths or tokens.
package servicelog
