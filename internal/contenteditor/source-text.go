package contenteditor

// CanEditSourceText is the projects:write roles: the people who manage a project's files.
func (a Actor) CanEditSourceText() bool {
	switch a.Role {
	case "admin", "localization_manager", "developer":
		return a.grantAllowsManage()
	default:
		return false
	}
}
