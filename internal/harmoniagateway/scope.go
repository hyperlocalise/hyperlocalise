package harmoniagateway

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
)

const (
	kindFile         = harmoniav1.ScopeKind_SCOPE_KIND_UNSPECIFIED
	kindFileStrings  = harmoniav1.ScopeKind_SCOPE_KIND_FILE_STRINGS
	kindFileActivity = harmoniav1.ScopeKind_SCOPE_KIND_FILE_ACTIVITY
)

// maxScopeKeys is how many strings a file strings scope may name. BenchmarkFileStringsScope and
// BenchmarkDatabaseHarmoniaFileStrings measure what it costs.
const maxScopeKeys = 500

// ofOneFile reports whether a scope covers rows of one file in one language.
func ofOneFile(scope *harmoniav1.Scope) bool {
	switch scope.GetKind() {
	case kindFile, kindFileStrings, kindFileActivity:
		return true
	default:
		return false
	}
}

// ScopeSource serves one kind of scope.
type ScopeSource struct {
	Authorizer Authorizer
	Store      Store
	// Kinds are the entities the scope holds. The store is not asked about any other.
	Kinds []harmoniafeed.EntityKind
	// Family is the reset markers the scope answers to, besides those that cover everything.
	Family harmoniafeed.Family
	// Topics, when set, names what the scope follows outside its project. It is asked each time a
	// client joins the feed, after its snapshot was read: a topic added later has a change of its
	// own in the project, which the store must answer for.
	Topics func(ctx context.Context, scope *harmoniav1.Scope) ([]string, error)
	// Watch, when set, serves the scope's changes in place of the feed, for rows that the change log
	// does not hold. Everything that changes after it returns is delivered, so the gateway calls it
	// before it reads the snapshot. A watch cannot go back to a cursor: a client that returns gets a
	// new snapshot, and one that can only pull over HTTP is refused. Family is not used.
	Watch func(ctx context.Context, scope *harmoniav1.Scope) (FeedSubscription, error)
}

// scopeSources is every kind the gateway serves, with the file scopes.
func scopeSources(cfg Config) (map[harmoniav1.ScopeKind]ScopeSource, error) {
	sources := map[harmoniav1.ScopeKind]ScopeSource{
		kindFile: {
			Authorizer: cfg.Authorizer,
			Store:      cfg.Store,
			Kinds: []harmoniafeed.EntityKind{
				harmoniafeed.KindTranslation, harmoniafeed.KindTranslationKey,
				harmoniafeed.KindTranslationComment, harmoniafeed.KindSegmentLock,
			},
			Family: harmoniafeed.FamilyEditor,
		},
	}
	for kind, source := range cfg.Scopes {
		if _, taken := sources[kind]; taken || scopeFields[kind] == nil {
			return nil, fmt.Errorf("harmoniagateway: scope kind %s cannot have a source", kind)
		}
		if source.Authorizer == nil || source.Store == nil || len(source.Kinds) == 0 ||
			(source.Family == "" && source.Watch == nil) {
			return nil, fmt.Errorf("harmoniagateway: scope kind %s needs an authorizer, a store, kinds, and a family or a watch", kind)
		}
		sources[kind] = source
	}
	return sources, nil
}

// scopeFields names the fields each kind of scope sets, besides the organization.
var scopeFields = map[harmoniav1.ScopeKind][]string{
	kindFile:         {"project_id", "branch", "file_id", "locale"},
	kindFileStrings:  {"project_id", "branch", "file_id", "locale"},
	kindFileActivity: {"project_id", "branch", "file_id", "locale"},
	harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_STATUS:       {"project_id"},
	harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_QUERIES:      {"project_id"},
	harmoniav1.ScopeKind_SCOPE_KIND_LANGUAGE_RESOURCES:   {"project_id", "locale"},
	harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_PROJECTS:   {},
	harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_FILES:        {"project_id"},
	harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_PROGRESS:     {"project_id"},
	harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_TASKS:      {},
	harmoniav1.ScopeKind_SCOPE_KIND_PERSON_TASKS:         {"user_id"},
	harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_GUIDELINES: {},
}

// source returns what serves a scope, or an error for a scope the client got wrong.
func (g *Gateway) source(scope *harmoniav1.Scope) (ScopeSource, error) {
	if scope == nil {
		return ScopeSource{}, errors.New("scope is required")
	}
	source, ok := g.sources[scope.GetKind()]
	if !ok {
		return ScopeSource{}, errors.New("scope.kind is not supported")
	}
	used := scopeFields[scope.GetKind()]
	fields := []struct{ name, value string }{
		{"organization_id", scope.GetOrganizationId()},
		{"project_id", scope.GetProjectId()},
		{"branch", scope.GetBranch()},
		{"file_id", scope.GetFileId()},
		{"locale", scope.GetLocale()},
		{"user_id", scope.GetUserId()},
	}
	for i, field := range fields {
		isUsed := i == 0 || slices.Contains(used, field.name)
		if isUsed && field.value == "" {
			return ScopeSource{}, fmt.Errorf("scope.%s is required", field.name)
		}
		// Two spellings of one scope would each get a subscription.
		if !isUsed && field.value != "" {
			return ScopeSource{}, fmt.Errorf("scope.%s does not belong to this kind of scope", field.name)
		}
		if len(field.value) > maxScopeFieldLength {
			return ScopeSource{}, fmt.Errorf("scope.%s is too long", field.name)
		}
	}
	if scope.GetRecentQueries() && scope.GetKind() != harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_QUERIES {
		return ScopeSource{}, errors.New("scope.recent_queries does not belong to this kind of scope")
	}
	if err := checkKeyIDs(scope); err != nil {
		return ScopeSource{}, err
	}
	return source, nil
}

// checkKeyIDs allows one spelling of a set of strings only, so that everyone who follows the same
// strings shares the reads of them.
func checkKeyIDs(scope *harmoniav1.Scope) error {
	ids := scope.GetKeyIds()
	if scope.GetKind() != kindFileStrings {
		if len(ids) > 0 {
			return errors.New("scope.key_ids does not belong to this kind of scope")
		}
		return nil
	}
	if len(ids) == 0 {
		return errors.New("scope.key_ids is required")
	}
	if len(ids) > maxScopeKeys {
		return fmt.Errorf("scope.key_ids has more than %d ids", maxScopeKeys)
	}
	for i, id := range ids {
		if parsed, err := uuid.Parse(id); err != nil || parsed.String() != id {
			return errors.New("scope.key_ids must be UUIDs in lower case")
		}
		if i > 0 && ids[i-1] >= id {
			return errors.New("scope.key_ids must be in ascending order, each once")
		}
	}
	return nil
}

// hasPresence reports whether a scope says who is in it: on which string of a file, or with which of
// a project's jobs or queries open. Whoever follows some of a file's strings has it through the
// file's activity.
func hasPresence(scope *harmoniav1.Scope) bool {
	switch scope.GetKind() {
	case kindFile, kindFileActivity,
		harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_STATUS, harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_QUERIES:
		return true
	default:
		return false
	}
}

// presenceScopeKey names whose presence a scope shows. Everyone in a file sees each other, whether
// they follow all of it or some of its strings, and so does everyone in a project's queries.
func presenceScopeKey(scope *harmoniav1.Scope) string {
	switch scope.GetKind() {
	case kindFileActivity:
		return fileKey(scope)
	case harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_QUERIES:
		return fmt.Sprintf("%s/%d", fileKey(scope), scope.GetKind())
	default:
		return scopeKey(scope)
	}
}

// fileKey is a file's Valkey presence key. Braces would break the key's hash tag.
func fileKey(scope *harmoniav1.Scope) string {
	return fmt.Sprintf("%s/%s/%s/%s/%s", scope.GetOrganizationId(), scope.GetProjectId(),
		scope.GetBranch(), scope.GetFileId(), scope.GetLocale())
}

// scopeKey names a scope: a connection follows each one once. A whole file's is its fileKey.
func scopeKey(scope *harmoniav1.Scope) string {
	key := fileKey(scope)
	if scope.GetKind() != kindFile {
		key = fmt.Sprintf("%s/%d", key, scope.GetKind())
	}
	if scope.GetUserId() != "" {
		key += "/" + scope.GetUserId()
	}
	if scope.GetRecentQueries() {
		key += "/recent"
	}
	if ids := scope.GetKeyIds(); len(ids) > 0 {
		// Every id has the same length, so nothing has to separate them.
		all := make([]byte, 0, len(ids)*len(ids[0]))
		for _, id := range ids {
			all = append(all, id...)
		}
		sum := sha256.Sum256(all)
		key += "/" + hex.EncodeToString(sum[:])
	}
	return key
}

// follow joins the feed at snapshot, with what the scope follows now.
func (g *Gateway) follow(ctx context.Context, source ScopeSource, scope *harmoniav1.Scope, snapshot string) (FeedSubscription, error) {
	filter := harmoniafeed.Filter{OrganizationID: scope.GetOrganizationId(), ProjectID: scope.GetProjectId()}
	if source.Topics != nil {
		topics, err := source.Topics(ctx, scope)
		if err != nil {
			return nil, fmt.Errorf("read the scope's topics: %w", err)
		}
		filter.Topics = topics
	}
	return g.cfg.Feed.Subscribe(ctx, filter, snapshot)
}

// splitBatch picks the changes that can concern a scope, and reports whether a reset marker
// covers it.
func splitBatch(source ScopeSource, scope *harmoniav1.Scope, changes []harmoniafeed.Change) ([]harmoniafeed.Change, bool) {
	isFile := ofOneFile(scope)
	var out []harmoniafeed.Change
	for _, c := range changes {
		isOtherBranch := isFile && c.Branch != "" && c.Branch != scope.GetBranch()
		switch {
		case c.Kind == harmoniafeed.KindReset:
			if !isOtherBranch && (c.Deleted || c.ResetFamily == "" || c.ResetFamily == source.Family && resetCovers(scope, c)) {
				return nil, true
			}
		case !slices.Contains(source.Kinds, c.Kind) || !mayHaveKey(scope, c):
		case isFile && c.Kind == harmoniafeed.KindTranslationKey:
			if !isOtherBranch {
				out = append(out, c)
			}
		case !isFile || c.Locale == scope.GetLocale():
			out = append(out, c)
		}
	}
	return out, false
}

// mayHaveKey reports whether a change can be to one of a scope's strings, so that a change elsewhere
// in a large file reads nothing. The log does not say which string a deleted lock was on.
func mayHaveKey(scope *harmoniav1.Scope, c harmoniafeed.Change) bool {
	if scope.GetKind() != kindFileStrings {
		return true
	}
	id := c.KeyID
	if c.Kind == harmoniafeed.KindTranslationKey {
		id = c.EntityID
	}
	if id == "" {
		return true
	}
	_, found := slices.BinarySearch(scope.GetKeyIds(), id)
	return found
}

// resetCovers reports whether a bulk write changed the scope's file and language. A scope that is
// not a file has everything in its project.
func resetCovers(scope *harmoniav1.Scope, marker harmoniafeed.Change) bool {
	if !ofOneFile(scope) {
		return true
	}
	return (marker.ResetFileIDs == nil || slices.ContainsFunc(marker.ResetFileIDs, func(id string) bool {
		return strings.EqualFold(id, scope.GetFileId()) // a client may write a UUID in capitals
	})) &&
		(marker.ResetLocales == nil || slices.Contains(marker.ResetLocales, scope.GetLocale()))
}
