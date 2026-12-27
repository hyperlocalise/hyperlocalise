package operations

import (
	"net/http"
	"strconv"
	"strings"
	"time"
)

// A client asks for an operation with Prefer: respond-async (RFC 7240). Others get the answer they
// always got, so that installed apps and integrations keep working.
const (
	preferHeader      = "Prefer"
	preferenceApplied = "Preference-Applied"
	respondAsync      = "respond-async"
)

// Polling starts at minPollWait and slows down to maxPollWait as the operation gets older.
const (
	minPollWait = time.Second
	maxPollWait = 10 * time.Second
)

// Asked reports whether the client wants an operation in place of a slow answer.
func Asked(r *http.Request) bool {
	for _, header := range r.Header.Values(preferHeader) {
		for preference := range strings.SplitSeq(header, ",") {
			name, _, _ := strings.Cut(preference, ";")
			if strings.EqualFold(strings.TrimSpace(name), respondAsync) {
				return true
			}
		}
	}
	return false
}

// AcceptedHeaders are the headers of the 202 that starts an operation. location is where the client
// reads it.
func AcceptedHeaders(o Operation, location string) map[string]string {
	headers := map[string]string{"Location": location, preferenceApplied: respondAsync}
	if wait := retryAfter(o, time.Now()); wait != "" {
		headers["Retry-After"] = wait
	}
	return headers
}

// PollHeaders tell the client when to ask again. There are none once the operation has ended.
func PollHeaders(o Operation) map[string]string {
	headers := map[string]string{}
	if wait := retryAfter(o, time.Now()); wait != "" {
		headers["Retry-After"] = wait
	}
	return headers
}

// retryAfter is a fifth of the operation's age, so that the last wait adds little to the whole.
func retryAfter(o Operation, now time.Time) string {
	if o.Ended() {
		return ""
	}
	wait := min(max(now.Sub(o.CreatedAt)/5, minPollWait), maxPollWait)
	return strconv.Itoa(int(wait / time.Second))
}
