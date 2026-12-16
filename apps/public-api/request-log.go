package main

import (
	"log/slog"
	"net/http"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
)

const serviceName = "public-api"

// requestLog is public-api's access line. The raw path and query are never logged: they carry
// file paths, locales, search text and other caller input; the route names the endpoint instead.
var requestLog = servicelog.Options{SuccessLevel: successLogLevel}

func requestLogMiddleware(next http.Handler) http.Handler { return requestLog.Middleware(next) }

func requestRoute(r *http.Request) string { return requestLog.Route(r) }

func requestID(r *http.Request) string { return servicelog.RequestID(r) }

// noteRequest attaches operational facts to this request's access line: ids, counts, reasons,
// upstream statuses. Do not pass customer text, file contents, source paths or tokens.
func noteRequest(r *http.Request, attrs ...any) { servicelog.Note(r, attrs...) }

// logRequestFailure puts the cause of a failed request on its access line, as go-svc does.
// operation is what failed ("list projects"), logged as the phase.
func logRequestFailure(w http.ResponseWriter, event, operation string, err error, extra ...any) {
	servicelog.FailResponse(w, event, strings.ReplaceAll(operation, " ", "_"), err, extra...)
}

func successLogLevel(route string) slog.Level {
	if strings.HasPrefix(route, "/ota/") || strings.HasPrefix(route, "/ofrep/") {
		// Apps poll these unauthenticated routes at volume; their successes are debug.
		return slog.LevelDebug
	}
	return slog.LevelInfo
}
