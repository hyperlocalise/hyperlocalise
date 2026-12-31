package main

import (
	"net/http"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
)

// requestLog is go-svc's access line: the shared format plus the bounded path.
var requestLog = servicelog.Options{Path: requestLogPath}

func requestLogMiddleware(next http.Handler) http.Handler { return requestLog.Middleware(next) }

func requestRoute(r *http.Request) string { return requestLog.Route(r) }

func requestID(r *http.Request) string { return servicelog.RequestID(r) }

// noteRequest attaches operational facts to this request's access line.
// It records what the handler decided: filter, counts, locale, role.
// Do not pass customer text, search queries, file contents, or source paths.
func noteRequest(r *http.Request, attrs ...any) { servicelog.Note(r, attrs...) }

func isHealthPath(path string) bool {
	return path == "/health"
}

// Dictionary paths include organization slugs and external project identifiers.
// Log route shapes instead of customer-provided path segments.
func requestLogPath(path string) string {
	parts := strings.Split(path, "/")
	if len(parts) >= 4 && parts[1] == "v1" && parts[2] == "projects" {
		return "/v1/projects/{projectId}/{resource}"
	}
	if len(parts) >= 5 && parts[1] == "v1" && parts[2] == "figma" && parts[3] == "projects" {
		return "/v1/figma/projects/{projectId}/{resource}"
	}
	if len(parts) < 5 || parts[1] != "v1" || parts[2] != "orgs" {
		return path
	}
	if parts[4] == "dictionaries" {
		return "/v1/orgs/{organizationSlug}/dictionaries/{resource}"
	}
	if parts[4] == "glossaries" {
		return "/v1/orgs/{organizationSlug}/glossaries/{resource}"
	}
	if parts[4] == "translation-memories" {
		return "/v1/orgs/{organizationSlug}/translation-memories/{resource}"
	}
	if len(parts) >= 7 && parts[4] == "projects" && parts[6] == "dictionaries" {
		return "/v1/orgs/{organizationSlug}/projects/{projectId}/dictionaries/{resource}"
	}
	if len(parts) >= 7 && parts[4] == "projects" && parts[6] == "qa-reports" {
		return "/v1/orgs/{organizationSlug}/projects/{projectId}/qa-reports/{resource}"
	}
	if len(parts) >= 7 && parts[4] == "projects" && parts[6] == "issue-sheet" {
		return "/v1/orgs/{organizationSlug}/projects/{projectId}/issue-sheet/{resource}"
	}
	if parts[4] == "qa-reports" {
		return "/v1/orgs/{organizationSlug}/qa-reports/{resource}"
	}
	if parts[4] == "members" {
		return "/v1/orgs/{organizationSlug}/members/{resource}"
	}
	if parts[4] == "connected-agents" {
		return "/v1/orgs/{organizationSlug}/connected-agents/{resource}"
	}
	if parts[4] == "api-keys" {
		return "/v1/orgs/{organizationSlug}/api-keys/{resource}"
	}
	if parts[4] == "reports" {
		return "/v1/orgs/{organizationSlug}/reports/{resource}"
	}
	if parts[4] == "issues" {
		return "/v1/orgs/{organizationSlug}/issues/{resource}"
	}
	if parts[4] == "issue-sheet" {
		return "/v1/orgs/{organizationSlug}/issue-sheet/{resource}"
	}
	if parts[4] == "notifications" {
		return "/v1/orgs/{organizationSlug}/notifications/{resource}"
	}
	if parts[4] == "notification-preferences" {
		if len(parts) >= 6 {
			return "/v1/orgs/{organizationSlug}/notification-preferences/{resource}"
		}
		return "/v1/orgs/{organizationSlug}/notification-preferences"
	}
	if parts[4] == "billing" {
		if len(parts) >= 6 {
			return "/v1/orgs/{organizationSlug}/billing/{resource}"
		}
		return "/v1/orgs/{organizationSlug}/billing"
	}
	if parts[4] == "mentions" {
		return "/v1/orgs/{organizationSlug}/mentions"
	}
	if parts[4] == "gitlab" {
		return "/v1/orgs/{organizationSlug}/gitlab/{resource}"
	}
	if parts[4] == "overview" {
		return "/v1/orgs/{organizationSlug}/overview/{resource}"
	}
	if parts[4] == "conversations" {
		return "/v1/orgs/{organizationSlug}/conversations/{resource}"
	}
	return path
}
