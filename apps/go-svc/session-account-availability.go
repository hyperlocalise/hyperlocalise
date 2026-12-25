package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"
	"unicode/utf8"
)

// When people are away or have time for more work (user_availability_periods, see
// docs/adr/2026-12-25-availability-design.md). It belongs to the account: someone who works in
// several workspaces says it once. Whoever gives them work reads it with the lists of people
// (member-handlers.go, project-jobs.go, vendor-team-members.go), and automatic assignment skips
// people who are away (auto-assign-task.ts in the web app).

const (
	availabilityAway    = "away"
	availabilityHasTime = "has_time"

	availabilityBodyLimit = 4 << 10
	// The most current and coming periods one person can have.
	availabilityMaxPeriods = 50
	availabilityMaxDays    = 366
	// Periods end at most this many days from now.
	availabilityMaxDaysAhead = 730
	// How far ahead other people see a period before it starts.
	availabilityShownDaysAhead = 14
)

type availabilityPeriod struct {
	ID   string `json:"id"`
	Kind string `json:"kind"`
	// StartsOn and EndsOn are the first and last day, such as "2026-12-28", in the person's own
	// time zone.
	StartsOn string `json:"startsOn"`
	EndsOn   string `json:"endsOn"`
	// IsNow is true while the period lasts, where the person is.
	IsNow bool `json:"isNow"`
}

type availabilityPeriodBody struct {
	Kind     string `json:"kind"`
	StartsOn string `json:"startsOn"`
	EndsOn   string `json:"endsOn"`
	Timezone string `json:"timezone"`
}

func (api *sessionAccountAPI) registerAvailability(mux *http.ServeMux, verifier SessionVerifier) {
	registerAuthenticated(mux, verifier, "GET /v1/me/availability", http.HandlerFunc(api.getAvailability))
	registerAuthenticated(mux, verifier, "POST /v1/me/availability", http.HandlerFunc(api.addAvailability))
	registerAuthenticated(mux, verifier, "DELETE /v1/me/availability/{periodId}", http.HandlerFunc(api.deleteAvailability))
}

func (api *sessionAccountAPI) getAvailability(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	userID, ok := api.loadUserID(w, r)
	if !ok {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), sessionAccountRequestTimeout)
	defer cancel()
	api.writeAvailability(ctx, w, r, userID, http.StatusOK)
}

func (api *sessionAccountAPI) addAvailability(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	userID, ok := api.availabilityWriter(w, r)
	if !ok {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, availabilityBodyLimit)
	var body availabilityPeriodBody
	if err := readAvailabilityPeriodBody(r, &body); err != nil || validateAvailabilityPeriod(body, time.Now()) != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{
			"error":   "invalid_availability_payload",
			"message": "Choose a first and a last day. The last day can't be in the past or more than two years away, and a period is at most 366 days.",
		})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), sessionAccountRequestTimeout)
	defer cancel()
	// Nobody needs the past ones. A day's margin covers every time zone.
	if _, err := api.pool.Exec(ctx, `
        delete from user_availability_periods
        where user_id = $1 and ends_on < (now() at time zone 'UTC')::date - 1`, userID); err != nil {
		writeAvailabilityFailure(w, r, "delete_past_availability", err)
		return
	}
	tag, err := api.pool.Exec(ctx, `
        insert into user_availability_periods (user_id, kind, starts_on, ends_on, timezone)
        select $1, $2, $3::date, $4::date, $5
        where (select count(*) from user_availability_periods where user_id = $1) < $6`,
		userID, body.Kind, body.StartsOn, body.EndsOn, body.Timezone, availabilityMaxPeriods)
	if err != nil {
		writeAvailabilityFailure(w, r, "add_availability", err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeJSON(w, http.StatusConflict, map[string]string{
			"error":   "too_many_availability_periods",
			"message": fmt.Sprintf("You can have at most %d periods. Remove one first.", availabilityMaxPeriods),
		})
		return
	}
	api.writeAvailability(ctx, w, r, userID, http.StatusCreated)
}

// deleteAvailability removes one of the person's own periods. One that is gone already, or is
// someone else's, changes nothing.
func (api *sessionAccountAPI) deleteAvailability(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	userID, ok := api.availabilityWriter(w, r)
	if !ok {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), sessionAccountRequestTimeout)
	defer cancel()
	if _, err := api.pool.Exec(ctx, `delete from user_availability_periods where user_id = $1 and id::text = $2`,
		userID, r.PathValue("periodId")); err != nil {
		writeAvailabilityFailure(w, r, "delete_availability", err)
		return
	}
	api.writeAvailability(ctx, w, r, userID, http.StatusOK)
}

func (api *sessionAccountAPI) availabilityWriter(w http.ResponseWriter, r *http.Request) (string, bool) {
	if denyBrowserMutation(r) {
		writeJSON(w, http.StatusForbidden, map[string]string{
			"error":   "forbidden",
			"message": "Cross-origin request denied",
		})
		return "", false
	}
	return api.loadUserID(w, r)
}

func (api *sessionAccountAPI) writeAvailability(ctx context.Context, w http.ResponseWriter, r *http.Request, userID string, status int) {
	byUser, err := loadAvailability(ctx, api.pool, []string{userID}, availabilityMaxDaysAhead, time.Now())
	if err != nil {
		writeAvailabilityFailure(w, r, "get_availability", err)
		return
	}
	writeJSON(w, status, map[string]any{"periods": availabilityOf(byUser, userID)})
}

func writeAvailabilityFailure(w http.ResponseWriter, r *http.Request, operation string, err error) {
	logRequestFailure(r, "session_account_request_failed", operation, err)
	writeJSON(w, http.StatusInternalServerError, map[string]string{
		"error":   "internal_error",
		"message": "An unexpected error occurred",
	})
}

func readAvailabilityPeriodBody(r *http.Request, dest *availabilityPeriodBody) error {
	decoder := json.NewDecoder(r.Body)
	if err := decoder.Decode(dest); err != nil {
		return err
	}
	var trailing any
	if err := decoder.Decode(&trailing); !errors.Is(err, io.EOF) {
		return errors.New("trailing json")
	}
	return nil
}

func validateAvailabilityPeriod(body availabilityPeriodBody, now time.Time) error {
	if body.Kind != availabilityAway && body.Kind != availabilityHasTime {
		return errors.New("invalid kind")
	}
	if utf8.RuneCountInString(body.Timezone) > userAppearanceTimezoneMaxLength {
		return errors.New("invalid timezone")
	}
	// LoadLocation takes "" as UTC and "Local" as the server's zone.
	if body.Timezone == "" || body.Timezone == "Local" {
		return errors.New("invalid timezone")
	}
	if _, err := time.LoadLocation(body.Timezone); err != nil {
		return err
	}
	starts, err := time.Parse(time.DateOnly, body.StartsOn)
	if err != nil {
		return err
	}
	ends, err := time.Parse(time.DateOnly, body.EndsOn)
	if err != nil {
		return err
	}
	today := availabilityToday(body.Timezone, now)
	if ends.Before(starts) || ends.Before(today) ||
		!ends.Before(starts.AddDate(0, 0, availabilityMaxDays)) ||
		ends.After(today.AddDate(0, 0, availabilityMaxDaysAhead)) {
		return errors.New("invalid days")
	}
	return nil
}

// availabilityToday is the day it is now in the time zone, as midnight UTC like the days in the
// database. A zone this server doesn't know counts as UTC, so one row can't break a list of people.
func availabilityToday(timezone string, now time.Time) time.Time {
	location, err := time.LoadLocation(timezone)
	if err != nil {
		location = time.UTC
	}
	year, month, day := now.In(location).Date()
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}

// loadAvailability gives each person's periods that last now or start within daysAhead days, the
// earliest first. People without any are left out.
func loadAvailability(ctx context.Context, db dictionaryDB, userIDs []string, daysAhead int, now time.Time) (map[string][]availabilityPeriod, error) {
	byUser := map[string][]availabilityPeriod{}
	if len(userIDs) == 0 {
		return byUser, nil
	}
	// A day more on both sides, because the person's day can be ahead of or behind UTC.
	rows, err := db.Query(ctx, `
        select user_id::text, id::text, kind, starts_on, ends_on, timezone
        from user_availability_periods
        where user_id = any($1::uuid[]) and ends_on >= $2::date - 1 and starts_on <= $2::date + 1 + $3::int
        order by starts_on, ends_on, id`, userIDs, now.UTC().Format(time.DateOnly), daysAhead)
	if err != nil {
		return nil, fmt.Errorf("list availability: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var userID, timezone string
		var period availabilityPeriod
		var starts, ends time.Time
		if err := rows.Scan(&userID, &period.ID, &period.Kind, &starts, &ends, &timezone); err != nil {
			return nil, fmt.Errorf("scan availability: %w", err)
		}
		today := availabilityToday(timezone, now)
		if ends.Before(today) || starts.After(today.AddDate(0, 0, daysAhead)) {
			continue
		}
		period.StartsOn = starts.Format(time.DateOnly)
		period.EndsOn = ends.Format(time.DateOnly)
		period.IsNow = !starts.After(today)
		byUser[userID] = append(byUser[userID], period)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate availability: %w", err)
	}
	return byUser, nil
}

// loadShownAvailability is what the people who give out work see of others: periods that last now
// or start within two weeks.
func loadShownAvailability(ctx context.Context, db dictionaryDB, userIDs []string) (map[string][]availabilityPeriod, error) {
	return loadAvailability(ctx, db, userIDs, availabilityShownDaysAhead, time.Now())
}

// availabilityOf is a person's periods as a list that is never null in JSON.
func availabilityOf(byUser map[string][]availabilityPeriod, userID string) []availabilityPeriod {
	if periods := byUser[userID]; periods != nil {
		return periods
	}
	return []availabilityPeriod{}
}
