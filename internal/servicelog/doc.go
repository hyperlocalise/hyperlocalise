// Package servicelog is the log format go-svc, public-api and the Lambdas share: JSON lines with
// Datadog correlation fields, and one line per request, message or invocation.
//
// Handlers add facts to the line with Note, Fail and NoteCode, or NoteContext and FailContext
// where there is no request. Identify names the organization, project, file or job the work is
// about. Never pass customer text, search queries, file contents, source paths or tokens.
//
// Package lambdalog writes the line for a Lambda.
package servicelog
