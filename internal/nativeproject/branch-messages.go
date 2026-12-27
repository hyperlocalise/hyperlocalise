package nativeproject

var branchErrorMessages = map[string]string{
	"invalid_branch_name":         "Enter a valid branch name.",
	"invalid_branch_title":        "Title must be 256 characters or fewer.",
	"branch_not_found":            "Branch not found.",
	"branch_name_taken":           "A branch with this name already exists.",
	"default_branch_required":     "The default branch is required.",
	"protected_branch":            "This branch is protected.",
	ArchivedCode:                  ArchivedMessage,
	"cannot_delete_default":       "The default branch cannot be deleted.",
	"cannot_delete_with_children": "Delete or merge child branches first.",
	"cannot_merge_into_self":      "Choose a different branch to merge into.",
	"cannot_merge_merged_branch":  "This branch is already merged.",
	"branch_busy":                 "People are saving strings on these branches. Nothing was changed. Try again in a moment.",
	"has_child_branches":          "Merge or delete child branches first.",
}

// BranchErrorMessage says what a branch error code means to the person.
func BranchErrorMessage(code string) string {
	if message, ok := branchErrorMessages[code]; ok {
		return message
	}
	return "Invalid branch"
}
