package nativejob

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
)

// SourceStoredFile is the stored file a file job translates.
type SourceStoredFile struct {
	ID          string
	ProjectID   *string
	CreatedBy   *string
	Filename    string
	SourceKind  string
	SHA256      string
	SourcePath  *string
	SourceHash  *string
	CommitSHA   *string
	WorkflowRun *string
	Surface     *string
}

// SourceFileVersion is a version of a project file.
type SourceFileVersion struct {
	ID                     string
	RepositorySourceFileID string
}

// EnsureSourceFileVersion ports ensureRepositorySourceFileVersionForStoredFile: the file's
// version (on the branch, when one is named; the default branch first otherwise), or a new
// version for an uploaded repository file that has none.
func EnsureSourceFileVersion(ctx context.Context, tx pgx.Tx, organizationID, projectID string, file SourceStoredFile, branch *string) (*SourceFileVersion, error) {
	where := "v.stored_file_id = $1 AND v.organization_id = $2 AND v.project_id = $3"
	args := []any{file.ID, organizationID, projectID}
	if branch != nil {
		name := NormalizeBranchName(*branch)
		if name == "" {
			name = "main"
		}
		where += " AND sf.branch_name = $4"
		args = append(args, name)
	}
	var version SourceFileVersion
	err := tx.QueryRow(ctx, `SELECT v.id::text, v.repository_source_file_id FROM repository_source_file_versions v
		JOIN repository_source_files sf ON sf.id = v.repository_source_file_id
		WHERE `+where+`
		ORDER BY CASE WHEN sf.branch_name = 'main' THEN 0 ELSE 1 END, v.created_at DESC, v.id DESC
		LIMIT 1`, args...).Scan(&version.ID, &version.RepositorySourceFileID)
	if err == nil {
		return &version, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("find source file version: %w", err)
	}
	if file.SourceKind != "repository_file" || file.ProjectID == nil || file.SourcePath == nil {
		return nil, nil
	}
	branchName := "main"
	if branch != nil && strings.TrimSpace(*branch) != "" {
		branchName = strings.TrimSpace(*branch)
	}
	text := func(value *string) string {
		if value == nil {
			return ""
		}
		return *value
	}
	sourceHash := text(file.SourceHash)
	if sourceHash == "" {
		sourceHash = file.SHA256
	}
	return InsertSourceFileVersion(ctx, tx, NewSourceVersion{
		OrganizationID: organizationID, ProjectID: *file.ProjectID, SourcePath: *file.SourcePath, Branch: branchName,
		StoredFileID: file.ID, SourceHash: sourceHash, CommitSHA: text(file.CommitSHA), WorkflowRunID: text(file.WorkflowRun),
		UploadedByUserID: text(file.CreatedBy), UploadSurface: text(file.Surface),
	})
}

// fileFormatsByExtension is the web app's formatsByExtension. Every format it names is a file
// job format; Office formats are included because the pinned sandbox CLI parses them.
var fileFormatsByExtension = map[string]string{
	".json": "json", ".jsonc": "jsonc", ".yaml": "yaml", ".yml": "yaml", ".arb": "arb",
	".xlf": "xliff", ".xlif": "xliff", ".xliff": "xliff", ".po": "po", ".pot": "po", ".ts": "qt-ts",
	".sdlxliff": "xliff", ".mqxliff": "xliff", ".mqxlz": "xliff",
	".html": "html", ".htm": "html", ".md": "markdown", ".markdown": "markdown", ".mdown": "markdown",
	".mkdn": "markdown", ".mdwn": "markdown", ".mkd": "markdown", ".mdx": "mdx", ".adoc": "asciidoc",
	".asciidoc": "asciidoc", ".asc": "asciidoc", ".txt": "txt", ".strings": "strings",
	".stringsdict": "stringsdict", ".xcstrings": "xcstrings", ".csv": "csv", ".tsv": "tsv",
	".toml": "toml", ".ini": "ini", ".xml": "xml", ".resx": "resx", ".resw": "resw",
	".properties": "properties", ".php": "php", ".ftl": "ftl", ".js": "javascript", ".jsx": "javascript",
	".mjs": "javascript", ".cjs": "javascript", ".tsx": "javascript", ".mts": "javascript",
	".cts": "javascript", ".liquid": "liquid", ".srt": "srt", ".vtt": "vtt", ".sbv": "sbv", ".svg": "svg",
	".lottie": "lottie", ".png": "png", ".jpg": "jpeg", ".jpeg": "jpeg", ".webp": "webp", ".mp4": "mp4",
	".docx": "docx", ".xlsx": "xlsx", ".xls": "xls", ".pptx": "pptx", ".pdf": "pdf",
}

// FileFormatOf is the file job format a filename's extension names.
func FileFormatOf(filename string) (string, bool) {
	dot := strings.LastIndex(filename, ".")
	if dot < 0 {
		return "", false
	}
	format, ok := fileFormatsByExtension[strings.ToLower(filename[dot:])]
	return format, ok
}

// ValidFileFormat reports whether format is a file job format.
func ValidFileFormat(format string) bool {
	for _, known := range fileFormatsByExtension {
		if known == format {
			return true
		}
	}
	return false
}

// NormalizeBranchName drops the spaces and slashes around a branch name.
func NormalizeBranchName(value string) string {
	return strings.Trim(strings.TrimSpace(value), "/")
}

// NormalizeSourcePath is the web app's normalizeSourcePath.
func NormalizeSourcePath(value string) string {
	value = strings.ReplaceAll(value, `\`, "/")
	for strings.HasPrefix(value, "./") {
		value = value[2:]
	}
	for strings.Contains(value, "//") {
		value = strings.ReplaceAll(value, "//", "/")
	}
	return value
}
