package joblifecycle

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/stretchr/testify/require"
)

func TestCheckAIFeaturesRefusesWhenAnyLevelIsOff(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	for name, tc := range map[string]struct {
		workspace, team, project bool
		want                     aipolicy.DisabledBy
	}{
		"all on":                       {false, false, false, aipolicy.On},
		"workspace off":                {true, false, false, aipolicy.Workspace},
		"team off":                     {false, true, false, aipolicy.Team},
		"project off":                  {false, false, true, aipolicy.Project},
		"the widest level is reported": {true, true, true, aipolicy.Workspace},
	} {
		t.Run(name, func(t *testing.T) {
			f := seed(t, pool)
			teamID := uuid.NewString()
			_, err := pool.Exec(ctx, `insert into teams (id, organization_id, slug, name, ai_disabled) values ($1, $2, 'legal', 'Legal', $3)`,
				teamID, f.orgID, tc.team)
			require.NoError(t, err)
			_, err = pool.Exec(ctx, `update organizations set ai_disabled = $2 where id = $1`, f.orgID, tc.workspace)
			require.NoError(t, err)
			_, err = pool.Exec(ctx, `update projects set team_id = $2, ai_disabled = $3 where id = $1`, f.projectID, teamID, tc.project)
			require.NoError(t, err)

			if tc.want == aipolicy.On {
				require.NoError(t, CheckAIPolicy(ctx, pool, f.orgID, f.projectID))
				return
			}
			// The switch comes before the plan, and holds on the workspace's own key.
			err = CheckAIFeatures(ctx, pool, nil, f.orgID, f.projectID, ModelSourceBYOK, nil)
			var refused *AIFeaturesError
			require.True(t, errors.As(err, &refused), "got %v", err)
			require.Equal(t, CodeAIDisabled, refused.Code)
			require.Equal(t, tc.want.Message(), refused.Message)

			// Work on no project follows the workspace alone.
			disabledBy, err := aipolicy.Read(ctx, pool, f.orgID, "")
			require.NoError(t, err)
			require.Equal(t, tc.workspace, disabledBy == aipolicy.Workspace)
		})
	}
}

func TestCheckAIPolicyRefusesWhenItCannotBeRead(t *testing.T) {
	pool := integrationPool(t)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	var refused *AIFeaturesError
	require.True(t, errors.As(CheckAIPolicy(ctx, pool, uuid.NewString(), ""), &refused))
	require.Equal(t, CodeAIFeaturesCheckFailed, refused.Code)
}
