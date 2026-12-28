package main

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func availabilityDay(days int) string {
	return time.Now().UTC().AddDate(0, 0, days).Format(time.DateOnly)
}

func availabilityBody(kind, startsOn, endsOn, timezone string) string {
	body, _ := json.Marshal(availabilityPeriodBody{Kind: kind, StartsOn: startsOn, EndsOn: endsOn, Timezone: timezone})
	return string(body)
}

func decodeAvailability(t *testing.T, raw []byte) []availabilityPeriod {
	t.Helper()
	var body struct {
		Periods []availabilityPeriod `json:"periods"`
	}
	require.NoError(t, json.Unmarshal(raw, &body))
	require.NotNil(t, body.Periods)
	return body.Periods
}

func TestSessionAccountAvailability(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "translator"})
	other := testenv.Seed(t, testenv.Options{Role: "translator"})
	api := &sessionAccountAPI{pool: scope.Pool}
	claims := AuthClaims{UserID: scope.WorkOSUserID}
	const path = "/v1/me/availability"

	empty := sessionAccountRequest(api, claims, http.MethodGet, path, "")
	require.Equal(t, http.StatusOK, empty.Code, empty.Body.String())
	require.Empty(t, decodeAvailability(t, empty.Body.Bytes()))

	later := sessionAccountRequest(api, claims, http.MethodPost, path, availabilityBody("away", availabilityDay(30), availabilityDay(40), "UTC"))
	require.Equal(t, http.StatusCreated, later.Code, later.Body.String())
	now := sessionAccountRequest(api, claims, http.MethodPost, path, availabilityBody("has_time", availabilityDay(0), availabilityDay(0), "UTC"))
	require.Equal(t, http.StatusCreated, now.Code, now.Body.String())
	periods := decodeAvailability(t, now.Body.Bytes())
	require.Len(t, periods, 2)
	require.Equal(t, "has_time", periods[0].Kind)
	require.True(t, periods[0].IsNow)
	require.Equal(t, availabilityDay(40), periods[1].EndsOn)
	require.False(t, periods[1].IsNow)

	// Nobody can remove someone else's.
	sessionAccountRequest(api, AuthClaims{UserID: other.WorkOSUserID}, http.MethodDelete, path+"/"+periods[1].ID, "")
	require.Len(t, decodeAvailability(t, sessionAccountRequest(api, claims, http.MethodGet, path, "").Body.Bytes()), 2)
	removed := sessionAccountRequest(api, claims, http.MethodDelete, path+"/"+periods[1].ID, "")
	require.Equal(t, http.StatusOK, removed.Code, removed.Body.String())
	require.Len(t, decodeAvailability(t, removed.Body.Bytes()), 1)

	for name, body := range map[string]string{
		"unknown kind":     availabilityBody("busy", availabilityDay(1), availabilityDay(2), "UTC"),
		"ends first":       availabilityBody("away", availabilityDay(3), availabilityDay(2), "UTC"),
		"over":             availabilityBody("away", availabilityDay(-5), availabilityDay(-2), "UTC"),
		"too long":         availabilityBody("away", availabilityDay(1), availabilityDay(367), "UTC"),
		"too far ahead":    availabilityBody("away", availabilityDay(740), availabilityDay(741), "UTC"),
		"not a day":        availabilityBody("away", "tomorrow", availabilityDay(2), "UTC"),
		"unknown zone":     availabilityBody("away", availabilityDay(1), availabilityDay(2), "Mars/Base"),
		"the server's own": availabilityBody("away", availabilityDay(1), availabilityDay(2), "Local"),
		"no zone":          availabilityBody("away", availabilityDay(1), availabilityDay(2), ""),
	} {
		rec := sessionAccountRequest(api, claims, http.MethodPost, path, body)
		require.Equal(t, http.StatusBadRequest, rec.Code, name)
		require.Contains(t, rec.Body.String(), "invalid_availability_payload", name)
	}
}

func TestSessionAccountAvailabilityLimit(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "translator"})
	api := &sessionAccountAPI{pool: scope.Pool}
	_, err := scope.Pool.Exec(t.Context(), `
        insert into user_availability_periods (user_id, kind, starts_on, ends_on, timezone)
        select $1, 'away', current_date + 3, current_date + 3, 'UTC' from generate_series(1, $2::int)`,
		scope.UserID, availabilityMaxPeriods)
	require.NoError(t, err)
	body := availabilityBody("away", availabilityDay(1), availabilityDay(2), "UTC")
	refused := sessionAccountRequest(api, AuthClaims{UserID: scope.WorkOSUserID}, http.MethodPost, "/v1/me/availability", body)
	require.Equal(t, http.StatusConflict, refused.Code, refused.Body.String())

	// Those that are over make room.
	_, err = scope.Pool.Exec(t.Context(), `
        update user_availability_periods set starts_on = current_date - 9, ends_on = current_date - 9 where user_id = $1`, scope.UserID)
	require.NoError(t, err)
	added := sessionAccountRequest(api, AuthClaims{UserID: scope.WorkOSUserID}, http.MethodPost, "/v1/me/availability", body)
	require.Equal(t, http.StatusCreated, added.Code, added.Body.String())
}

// A day starts and ends where the person is, not where the server is.
func TestLoadAvailabilityTimeZones(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "translator"})
	load := func(timezone, now string) []availabilityPeriod {
		t.Helper()
		_, err := scope.Pool.Exec(t.Context(), `delete from user_availability_periods where user_id = $1`, scope.UserID)
		require.NoError(t, err)
		_, err = scope.Pool.Exec(t.Context(), `
            insert into user_availability_periods (user_id, kind, starts_on, ends_on, timezone)
            values ($1, 'away', '2026-12-28', '2026-12-30', $2)`, scope.UserID, timezone)
		require.NoError(t, err)
		at, err := time.Parse(time.RFC3339, now)
		require.NoError(t, err)
		byUser, err := loadAvailability(t.Context(), scope.Pool, []string{scope.UserID}, 14, at)
		require.NoError(t, err)
		return byUser[scope.UserID]
	}

	// 28 December has begun in Sydney, not yet in Los Angeles.
	require.True(t, load("Australia/Sydney", "2026-12-27T14:00:00Z")[0].IsNow)
	require.False(t, load("America/Los_Angeles", "2026-12-28T07:00:00Z")[0].IsNow)
	// 30 December is over in Sydney, and still lasts in Los Angeles.
	require.Empty(t, load("Australia/Sydney", "2026-12-30T14:00:00Z"))
	require.True(t, load("America/Los_Angeles", "2026-12-31T07:00:00Z")[0].IsNow)
	// Others see it two weeks before, not earlier.
	require.Empty(t, load("UTC", "2026-12-13T12:00:00Z"))
	require.Len(t, load("UTC", "2026-12-14T12:00:00Z"), 1)
	// A zone the server doesn't know breaks nothing.
	require.True(t, load("Mars/Base", "2026-12-28T12:00:00Z")[0].IsNow)
}
