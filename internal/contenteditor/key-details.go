package contenteditor

// CanEditKeyDetails is the projects:write roles, who manage a project's strings. Tags and the
// design link describe the string itself, so translators and reviewers only read them.
func (a Actor) CanEditKeyDetails() bool {
	switch a.Role {
	case "admin", "localization_manager", "developer":
		return a.grantAllowsManage()
	default:
		return false
	}
}
