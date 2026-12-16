package main

import (
	"net/http"

	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
)

// logRequestFailure records a handled API outcome, including 4xx and deferred
// 501 responses. Inside request middleware the outcome is attached to that
// request's access line. Outside middleware it is logged on its own.
// Argument values and customer text are not logged.
func logRequestFailure(r *http.Request, event, phase string, err error, extra ...any) {
	if r == nil || err == nil {
		return
	}
	attrs := []any{"path", requestLogPath(r.URL.Path)}
	if claims, ok := r.Context().Value(authContextKey{}).(AuthClaims); ok && claims.UserID != "" {
		attrs = append(attrs, "user_id", claims.UserID)
	}
	servicelog.Fail(r, event, phase, err, append(attrs, extra...)...)
}
