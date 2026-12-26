package contenteditor

import (
	"context"
	"regexp"
	"slices"

	"github.com/jackc/pgx/v5"
)

// groupMentionPattern matches the links the comment box writes for everyone and for a team. `(` and
// `)` keep a comment that only talks about the address from telling a whole project.
var groupMentionPattern = regexp.MustCompile(
	`\]\(mention:(?:(everyone)|team:([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}))\)`)

// MentionedGroups is the groups of people a comment mentions. They are read from its text each time
// and not saved as mentioned people: who is in a team changes, and nobody is made to follow a query
// or a thread because everyone was mentioned in it once.
type MentionedGroups struct {
	Everyone bool
	TeamIDs  []string
}

// GroupsMentionedIn reads the groups a comment's text mentions.
func GroupsMentionedIn(text string) MentionedGroups {
	groups := MentionedGroups{}
	for _, match := range groupMentionPattern.FindAllStringSubmatch(text, -1) {
		if match[1] != "" {
			groups.Everyone = true
		} else if !slices.Contains(groups.TeamIDs, match[2]) {
			groups.TeamIDs = append(groups.TeamIDs, match[2])
		}
	}
	return groups
}

// Without drops the groups that were already mentioned before, so an edit tells only new ones.
func (g MentionedGroups) Without(before MentionedGroups) MentionedGroups {
	return MentionedGroups{
		Everyone: g.Everyone && !before.Everyone,
		TeamIDs: slices.DeleteFunc(slices.Clone(g.TeamIDs), func(id string) bool {
			return slices.Contains(before.TeamIDs, id)
		}),
	}
}

// Members lists the people of the groups who can open the project. Everyone is all of them; people
// in vendor teams never are among them.
func (g MentionedGroups) Members(ctx context.Context, db DB, organizationID, projectID string) ([]string, error) {
	if !g.Everyone && len(g.TeamIDs) == 0 {
		return nil, nil
	}
	rows, err := db.Query(ctx, `
        select m.user_id::text
        from organization_memberships m
        join projects p on p.id = $2 and p.organization_id = $1
        where m.organization_id = $1
          and `+IssueProjectMemberSQL("$1")+`
          and ($3 or exists (
              select 1 from team_memberships gm
              join teams g on g.id = gm.team_id
              where gm.user_id = m.user_id and g.organization_id = $1 and g.id = any($4::uuid[])
          ))
        order by m.user_id`, organizationID, projectID, g.Everyone, g.TeamIDs)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}
