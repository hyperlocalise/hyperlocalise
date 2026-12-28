package contenteditor

import (
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/qapolicy"
)

// qaProjectTeamAccessSQL is the same team gate as ownedNativeProject: org-wide
// for teams:write roles, otherwise membership on the project team (or default).
const qaProjectTeamAccessSQL = `($%d or exists(
            select 1 from team_memberships m
            join teams t on t.id = m.team_id
            where m.user_id = $%d and t.organization_id = $%d
            and (t.id = p.team_id or (p.team_id is null and t.slug = 'default'))
        ))`

// FormatQaProjectTeamAccessSQL is the team gate: org-wide or the owning team. Routes that change
// a project keep it. Read routes that also open to project access grants use
// FormatProjectReadAccessSQL (project-access.go).
func FormatQaProjectTeamAccessSQL(orgWideParam, userParam, orgParam int) string {
	return fmt.Sprintf(qaProjectTeamAccessSQL, orgWideParam, userParam, orgParam)
}

// QaCheckSetting mirrors QaCheckSetting in apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-policy.ts.
// Its validation lives in internal/qapolicy, shared with project templates.
type QaCheckSetting qapolicy.CheckSetting

type QaCheckLocaleSetting = qapolicy.CheckLocaleSetting

// normalizeQaLocale matches normalizeQaLocale in apps/hyperlocalise-web/src/packages/qa/setting-checks/qa-policy.ts.
func normalizeQaLocale(locale string) string {
	return qapolicy.NormalizeLocale(locale)
}

// ForLocale is the check's level for one target locale.
func (setting QaCheckSetting) ForLocale(locale string) QaCheckLocaleSetting {
	if override, ok := setting.Locales[normalizeQaLocale(locale)]; ok {
		return override
	}
	return QaCheckLocaleSetting{Enabled: setting.Enabled, Severity: setting.Severity}
}

// MustFix is whether the check blocks a locale and only a project manager may set it aside.
func (setting QaCheckSetting) MustFix(locale string) bool {
	level := setting.ForLocale(locale)
	return level.Enabled && level.Severity == "error" && setting.Dismissible != nil && !*setting.Dismissible
}
