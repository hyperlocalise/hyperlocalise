package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

// These tests cover the job template body checks without a database. The HTTP lifecycle and
// the member and team checks live in settings-api_test.go behind GO_SVC_INTEGRATION.

func decodeJobTemplateSteps(t *testing.T, raw string) []jobTemplateStepBody {
	t.Helper()
	var steps []jobTemplateStepBody
	require.NoError(t, json.Unmarshal([]byte(raw), &steps))
	return steps
}

// requireJobTemplatePayloadError checks err is a 400 invalid_job_template_payload whose form
// error contains want.
func requireJobTemplatePayloadError(t *testing.T, err error, want string) {
	t.Helper()
	require.Error(t, err)
	var failure *settingsError
	require.True(t, errors.As(err, &failure), "expected a settingsError, got %T", err)
	require.Equal(t, http.StatusBadRequest, failure.status)
	require.Equal(t, jobTemplateInvalidPayload, failure.code)
	details, ok := failure.details.(map[string]any)
	require.True(t, ok)
	formErrors, ok := details["formErrors"].([]string)
	require.True(t, ok)
	require.Len(t, formErrors, 1)
	require.Contains(t, formErrors[0], want)
}

func TestParseJobTemplateName(t *testing.T) {
	got, err := parseJobTemplateName("  MTPE  ")
	require.NoError(t, err)
	require.Equal(t, "MTPE", got)

	// The limit counts characters, not bytes.
	got, err = parseJobTemplateName(strings.Repeat("é", jobTemplateNameMaxLength))
	require.NoError(t, err)
	require.Equal(t, jobTemplateNameMaxLength, len([]rune(got)))

	for _, raw := range []string{"", "   ", "\t\n", strings.Repeat("a", jobTemplateNameMaxLength+1)} {
		_, err := parseJobTemplateName(raw)
		requireJobTemplatePayloadError(t, err, "name must be 1 to 120 characters")
	}
}

func TestParseJobTemplateDescription(t *testing.T) {
	got, err := parseJobTemplateDescription("  ")
	require.NoError(t, err)
	require.Empty(t, got, "a blank description clears it")

	_, err = parseJobTemplateDescription(strings.Repeat("ü", jobTemplateDescMaxLength))
	require.NoError(t, err)

	_, err = parseJobTemplateDescription(strings.Repeat("a", jobTemplateDescMaxLength+1))
	requireJobTemplatePayloadError(t, err, "description must be at most 2000 characters")
}

func TestParseJobTemplateHead(t *testing.T) {
	for _, head := range []string{"none", "ai_translate"} {
		got, err := parseJobTemplateHead(head)
		require.NoError(t, err)
		require.Equal(t, head, got)
	}
	for _, head := range []string{"", "None", " none", "ai-translate", "translate"} {
		_, err := parseJobTemplateHead(head)
		requireJobTemplatePayloadError(t, err, "head must be none or ai_translate")
	}
}

func TestWholeNumber(t *testing.T) {
	ptr := func(v float64) *float64 { return &v }
	cases := []struct {
		name  string
		value *float64
		want  int
		ok    bool
	}{
		{name: "missing", value: nil},
		{name: "low bound", value: ptr(1), want: 1, ok: true},
		{name: "high bound", value: ptr(10), want: 10, ok: true},
		{name: "whole float", value: ptr(4.0), want: 4, ok: true},
		{name: "below", value: ptr(0)},
		{name: "above", value: ptr(11)},
		{name: "negative", value: ptr(-1)},
		{name: "fraction", value: ptr(1.5)},
		{name: "tiny fraction", value: ptr(1.0000001)},
		{name: "nan", value: ptr(math.NaN())},
		{name: "infinity", value: ptr(math.Inf(1))},
		{name: "huge", value: ptr(1e300)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, ok := wholeNumber(tc.value, 1, 10)
			require.Equal(t, tc.ok, ok)
			require.Equal(t, tc.want, got)
		})
	}
}

func TestParseJobTemplateStepsAccepts(t *testing.T) {
	teamID := uuid.NewString()
	steps, err := parseJobTemplateSteps(decodeJobTemplateSteps(t, `[
		{"id":" pe ","step":"post_edit","assignment":{"mode":"direct","workosUserId":"  user_1  "},"dueInHours":8760,"claimWithinHours":720},
		{"id":"proof_2","step":"proofread","title":"  Final read  ","differentReviewer":"all_earlier",
		 "assignment":{"mode":"auto","audience":[{"kind":"team","teamId":"`+strings.ToUpper(teamID)+`","roles":["reviewer"]},{"kind":"user","workosUserId":"user_2"}]}},
		{"id":"c","step":"proofread","assignment":{"mode":"claim","audience":[{"kind":"user","workosUserId":"user_3"}]}},
		{"id":"u","step":"post_edit","assignment":{"mode":"unassigned"}},
		{"id":"a","step":"post_edit","assignment":{"mode":"at_apply"}},
		{"id":"r","step":"post_edit","assignment":{"mode":"auto","strategy":"round_robin","audience":[{"kind":"user","workosUserId":"user_4"}]}}
	]`))
	require.NoError(t, err)
	require.Len(t, steps, 6)

	require.Equal(t, "pe", steps[0].ID, "the id is trimmed")
	require.Equal(t, "user_1", steps[0].Assignment.WorkosUserID, "the user id is trimmed")
	require.Equal(t, 8760, *steps[0].DueInHours)
	require.Equal(t, 720, *steps[0].ClaimWithinHours)
	require.Nil(t, steps[0].Title)

	require.Equal(t, "Final read", *steps[1].Title)
	require.Equal(t, "all_earlier", *steps[1].DifferentReviewer)
	require.Equal(t, "least_busy", steps[1].Assignment.Strategy, "auto defaults to least_busy")
	require.Equal(t, teamID, steps[1].Assignment.Audience[0].TeamID, "team ids are saved in canonical form")
	require.Equal(t, []string{"reviewer"}, steps[1].Assignment.Audience[0].Roles)

	require.Empty(t, steps[2].Assignment.Strategy, "claim has no strategy")
	require.Equal(t, "unassigned", steps[3].Assignment.Mode)
	require.Equal(t, "at_apply", steps[4].Assignment.Mode)
	require.Equal(t, "round_robin", steps[5].Assignment.Strategy)

	// Saved steps leave out what the body left out, as the web app saves them.
	encoded, err := json.Marshal(steps[3])
	require.NoError(t, err)
	require.JSONEq(t, `{"id":"u","step":"post_edit","assignment":{"mode":"unassigned"}}`, string(encoded))
}

func TestParseJobTemplateStepsRejects(t *testing.T) {
	step := func(fields string) string {
		return `{"id":"pe","step":"post_edit","assignment":{"mode":"unassigned"}` + fields + `}`
	}
	tenSteps := make([]string, 11)
	for i := range tenSteps {
		tenSteps[i] = `{"id":"s` + string(rune('a'+i)) + `","step":"post_edit","assignment":{"mode":"unassigned"}}`
	}
	twentyOne := make([]string, jobTemplateMaxAudience+1)
	for i := range twentyOne {
		twentyOne[i] = `{"kind":"user","workosUserId":"u"}`
	}
	cases := []struct {
		name string
		raw  string
		want string
	}{
		{name: "no steps", raw: `[]`, want: "1 to 10 steps"},
		{name: "eleven steps", raw: "[" + strings.Join(tenSteps, ",") + "]", want: "1 to 10 steps"},
		{name: "duplicate ids", raw: "[" + step("") + "," + step("") + "]", want: "its own id"},
		{name: "duplicate ids after trimming", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"unassigned"}},{"id":" pe","step":"post_edit","assignment":{"mode":"unassigned"}}]`, want: "its own id"},
		{name: "missing id", raw: `[{"step":"post_edit","assignment":{"mode":"unassigned"}}]`, want: "lowercase letters"},
		{name: "uppercase id", raw: `[{"id":"PE","step":"post_edit","assignment":{"mode":"unassigned"}}]`, want: "lowercase letters"},
		{name: "dashed id", raw: `[{"id":"post-edit","step":"post_edit","assignment":{"mode":"unassigned"}}]`, want: "lowercase letters"},
		{name: "long id", raw: `[{"id":"` + strings.Repeat("a", 33) + `","step":"post_edit","assignment":{"mode":"unassigned"}}]`, want: "lowercase letters"},
		{name: "blank id", raw: `[{"id":"  ","step":"post_edit","assignment":{"mode":"unassigned"}}]`, want: "lowercase letters"},
		{name: "unknown step", raw: `[{"id":"pe","step":"review","assignment":{"mode":"unassigned"}}]`, want: "translate, post_edit or proofread"},
		{name: "missing step", raw: `[{"id":"pe","assignment":{"mode":"unassigned"}}]`, want: "translate, post_edit or proofread"},
		{name: "long title", raw: "[" + step(`,"title":"`+strings.Repeat("t", jobTemplateTitleMaxLength+1)+`"`) + "]", want: "title must be at most 120"},
		{name: "missing assignment", raw: `[{"id":"pe","step":"post_edit"}]`, want: "assignment is required"},
		{name: "missing mode", raw: `[{"id":"pe","step":"post_edit","assignment":{}}]`, want: "assignment mode is required"},
		{name: "unknown mode", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"random"}}]`, want: "not supported"},
		{name: "direct without user", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"direct"}}]`, want: "workosUserId is required"},
		{name: "direct blank user", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"direct","workosUserId":"   "}}]`, want: "1 to 128 characters"},
		{name: "direct long user", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"direct","workosUserId":"` + strings.Repeat("u", 129) + `"}}]`, want: "1 to 128 characters"},
		{name: "claim without audience", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"claim"}}]`, want: "1 to 20 people or teams"},
		{name: "claim empty audience", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"claim","audience":[]}}]`, want: "1 to 20 people or teams"},
		{name: "auto big audience", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"auto","audience":[` + strings.Join(twentyOne, ",") + `]}}]`, want: "1 to 20 people or teams"},
		{name: "unknown strategy", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"auto","strategy":"random","audience":[{"kind":"user","workosUserId":"u"}]}}]`, want: "strategy must be"},
		{name: "audience without kind", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"claim","audience":[{"workosUserId":"u"}]}}]`, want: "audience kind is required"},
		{name: "audience unknown kind", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"claim","audience":[{"kind":"group"}]}}]`, want: "user or team"},
		{name: "team without id", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"claim","audience":[{"kind":"team"}]}}]`, want: "teamId is required"},
		{name: "team bad id", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"claim","audience":[{"kind":"team","teamId":"not-a-uuid"}]}}]`, want: "teamId must be a UUID"},
		{name: "audience user without id", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"claim","audience":[{"kind":"user"}]}}]`, want: "workosUserId is required"},
		{name: "unknown role", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"claim","audience":[{"kind":"user","workosUserId":"u","roles":["owner"]}]}}]`, want: "workspace roles"},
		{name: "too many roles", raw: `[{"id":"pe","step":"post_edit","assignment":{"mode":"claim","audience":[{"kind":"user","workosUserId":"u","roles":["admin","admin","admin","admin","admin","admin","admin","admin","admin","admin","admin"]}]}}]`, want: "at most 10 roles"},
		{name: "zero due hours", raw: "[" + step(`,"dueInHours":0`) + "]", want: "dueInHours must be"},
		{name: "fractional due hours", raw: "[" + step(`,"dueInHours":1.5`) + "]", want: "dueInHours must be"},
		{name: "due hours over a year", raw: "[" + step(`,"dueInHours":8761`) + "]", want: "dueInHours must be"},
		{name: "zero claim hours", raw: "[" + step(`,"claimWithinHours":0`) + "]", want: "claimWithinHours must be"},
		{name: "claim hours over a month", raw: "[" + step(`,"claimWithinHours":721`) + "]", want: "claimWithinHours must be"},
		{name: "unknown reviewer rule", raw: "[" + step(`,"differentReviewer":"any"`) + "]", want: "differentReviewer must be"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := parseJobTemplateSteps(decodeJobTemplateSteps(t, tc.raw))
			requireJobTemplatePayloadError(t, err, tc.want)
		})
	}
}

func TestCheckJobTemplateStepOrder(t *testing.T) {
	steps := func(kinds ...string) []jobTemplateStep {
		out := make([]jobTemplateStep, len(kinds))
		for i, kind := range kinds {
			out[i] = jobTemplateStep{ID: fmt.Sprintf("s%d", i), Step: kind}
		}
		return out
	}
	require.NoError(t, checkJobTemplateStepOrder("none", steps("translate", "post_edit", "proofread")))
	require.NoError(t, checkJobTemplateStepOrder("ai_translate", steps("post_edit", "proofread")))
	require.NoError(t, checkJobTemplateStepOrder("none", steps("proofread")))

	for name, tc := range map[string]struct {
		head  string
		kinds []string
		want  string
	}{
		"translate after another step":   {head: "none", kinds: []string{"post_edit", "translate"}, want: "only be the first step"},
		"two translate steps":            {head: "none", kinds: []string{"translate", "translate"}, want: "only be the first step"},
		"translate after AI translation": {head: "ai_translate", kinds: []string{"translate", "proofread"}, want: "starts with AI translation"},
	} {
		t.Run(name, func(t *testing.T) {
			err := checkJobTemplateStepOrder(tc.head, steps(tc.kinds...))
			var failure *settingsError
			require.ErrorAs(t, err, &failure)
			require.Equal(t, http.StatusBadRequest, failure.status)
			require.Equal(t, jobTemplateStepOrderCode, failure.code)
			require.Contains(t, failure.message, tc.want)
		})
	}
}

func TestJobTemplateUpdateBodyTellsLeftOutFromNull(t *testing.T) {
	var body jobTemplateUpdateBody
	require.NoError(t, json.Unmarshal([]byte(`{"expectedRevision":2,"name":null,"head":"none"}`), &body))
	require.True(t, body.Name.Set)
	require.Nil(t, body.Name.Value, "null is sent, so the handler can refuse it")
	require.True(t, body.Head.Set)
	require.Equal(t, "none", *body.Head.Value)
	require.False(t, body.Description.Set, "a left-out field keeps its saved value")
	require.False(t, body.Steps.Set)
}

func TestCountDistinct(t *testing.T) {
	require.Equal(t, 0, countDistinct(nil))
	require.Equal(t, 2, countDistinct([]string{"a", "b", "a"}))
}

func FuzzParseJobTemplateSteps(f *testing.F) {
	f.Add(`[{"id":"pe","step":"post_edit","assignment":{"mode":"unassigned"}}]`)
	f.Add(`[{"id":"p","step":"proofread","assignment":{"mode":"auto","audience":[{"kind":"team","teamId":"00000000-0000-0000-0000-000000000000"}]},"dueInHours":1e308}]`)
	f.Add(`[{"id":"p","step":"proofread","assignment":{"mode":"direct","workosUserId":"u"},"claimWithinHours":-0}]`)
	f.Fuzz(func(t *testing.T, raw string) {
		var body []jobTemplateStepBody
		if json.Unmarshal([]byte(raw), &body) != nil {
			return
		}
		steps, err := parseJobTemplateSteps(body)
		if err != nil {
			var failure *settingsError
			if !errors.As(err, &failure) || failure.status != http.StatusBadRequest {
				t.Fatalf("unexpected error %v", err)
			}
			return
		}
		if len(steps) < 1 || len(steps) > jobTemplateMaxSteps {
			t.Fatalf("accepted %d steps", len(steps))
		}
		seen := map[string]bool{}
		for _, step := range steps {
			if !jobTemplateStepIDPattern.MatchString(step.ID) || seen[step.ID] {
				t.Fatalf("accepted step id %q", step.ID)
			}
			seen[step.ID] = true
			if step.DueInHours != nil && (*step.DueInHours < 1 || *step.DueInHours > jobTemplateMaxDueInHours) {
				t.Fatalf("accepted dueInHours %d", *step.DueInHours)
			}
			if step.ClaimWithinHours != nil && (*step.ClaimWithinHours < 1 || *step.ClaimWithinHours > jobTemplateMaxClaimHours) {
				t.Fatalf("accepted claimWithinHours %d", *step.ClaimWithinHours)
			}
			if _, err := json.Marshal(step); err != nil {
				t.Fatalf("saved step does not encode: %v", err)
			}
		}
	})
}
