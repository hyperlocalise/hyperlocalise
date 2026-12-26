package contenteditor

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/taskaudience"
)

// OwnedFileTaskSQL matches a post-edit or proofread task on one file that the person owns and
// (or a translate task on one file) that is open or, with includeWaiting, still waiting for an
// earlier job. The jobs row is aliased
// j; the arguments are the positions of the organization id and the person's user id.
func OwnedFileTaskSQL(organizationArg, userArg int, includeWaiting bool) string {
	return fmt.Sprintf(`(j.organization_id = $%d and j.owner_user_id = $%d and %s)`,
		organizationArg, userArg, FileTaskSQL(includeWaiting))
}

// FileTaskSQL matches a translate, post-edit or proofread task on one file (aliased j) that is
// open or, with includeWaiting, a post-edit or proofread task still waiting for an earlier job
// (taskaudience.FileTaskSQL).
func FileTaskSQL(includeWaiting bool) string {
	return taskaudience.FileTaskSQL(includeWaiting)
}

// TaskFileJoinSQL joins a job (aliased j) to the one file it is on (taskaudience.FileJoinSQL).
const TaskFileJoinSQL = taskaudience.FileJoinSQL

// editorTaskFile is one file a person reaches through open tasks they own, with the languages
// those tasks cover. A language maps to true when one of the tasks is a proofread task.
type editorTaskFile struct {
	sourcePath, branch string
	proofreadByLocale  map[string]bool
}

// EditorTaskScope limits a person who reaches a project through their own open tasks, and not
// through the team rule, to those tasks' files and languages.
type EditorTaskScope struct {
	files []editorTaskFile
}

func (s *EditorTaskScope) file(sourcePath, branch string) *editorTaskFile {
	for i := range s.files {
		if s.files[i].sourcePath == sourcePath && s.files[i].branch == branch {
			return &s.files[i]
		}
	}
	return nil
}

func (s *EditorTaskScope) AllowsFile(sourcePath, branch string) bool {
	return s.file(sourcePath, branch) != nil
}

func (s *EditorTaskScope) Allows(sourcePath, branch, locale string) bool {
	file := s.file(sourcePath, branch)
	if file == nil {
		return false
	}
	_, ok := file.proofreadByLocale[locale]
	return ok
}

// AllowsOnAnyBranch is Allows for something that names no branch, such as a picture in a comment,
// which stays with its comment when a branch is copied or merged.
func (s *EditorTaskScope) AllowsOnAnyBranch(sourcePath, locale string) bool {
	for _, file := range s.files {
		if file.sourcePath != sourcePath {
			continue
		}
		if _, ok := file.proofreadByLocale[locale]; ok {
			return true
		}
	}
	return false
}

// LoadEditorTaskScope reads the files and languages of the open tasks the person owns in the
// project. It returns nil when they own none.
func LoadEditorTaskScope(ctx context.Context, db DB, organizationID, userID, projectID string) (*EditorTaskScope, error) {
	rows, err := db.Query(ctx, `
        select sf.source_path, sf.branch_name,
            coalesce(j.input_payload->'targetLocales', '[]'::jsonb),
            coalesce(j.input_payload->'metadata'->>'workflowTaskStep', '')
        from jobs j
        `+TaskFileJoinSQL+`
        where j.project_id = $3 and `+OwnedFileTaskSQL(1, 2, false),
		organizationID, userID, projectID)
	if err != nil {
		return nil, fmt.Errorf("load task scope: %w", err)
	}
	defer rows.Close()
	scope := &EditorTaskScope{}
	for rows.Next() {
		var sourcePath, branch, step string
		var rawLocales []byte
		if err := rows.Scan(&sourcePath, &branch, &rawLocales, &step); err != nil {
			return nil, fmt.Errorf("scan task scope: %w", err)
		}
		var locales []string
		if err := json.Unmarshal(rawLocales, &locales); err != nil {
			// A task whose saved languages cannot be read opens nothing.
			continue
		}
		file := scope.file(sourcePath, branch)
		if file == nil {
			scope.files = append(scope.files, editorTaskFile{sourcePath: sourcePath, branch: branch, proofreadByLocale: map[string]bool{}})
			file = &scope.files[len(scope.files)-1]
		}
		for _, locale := range locales {
			locale = strings.TrimSpace(locale)
			if locale == "" {
				continue
			}
			// "edit" is a post-edit task and "translate" a translate task; anything else on a
			// proofread job is a proofread task.
			file.proofreadByLocale[locale] = file.proofreadByLocale[locale] || (step != "edit" && step != "translate")
		}
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate task scope: %w", err)
	}
	if len(scope.files) == 0 {
		return nil, nil
	}
	return scope, nil
}
