package harmoniagateway

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
)

const kindFile = harmoniav1.ScopeKind_SCOPE_KIND_UNSPECIFIED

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
	kindFile: {"project_id", "branch", "file_id", "locale"},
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
	return source, nil
}

// scopeKey names a scope: a connection follows each one once. A file's key is also its Valkey
// presence key. Braces would break the key's hash tag.
func scopeKey(scope *harmoniav1.Scope) string {
	key := fmt.Sprintf("%s/%s/%s/%s/%s", scope.GetOrganizationId(), scope.GetProjectId(),
		scope.GetBranch(), scope.GetFileId(), scope.GetLocale())
	if scope.GetKind() != kindFile {
		key = fmt.Sprintf("%s/%d", key, scope.GetKind())
	}
	if scope.GetUserId() != "" {
		key += "/" + scope.GetUserId()
	}
	if scope.GetRecentQueries() {
		key += "/recent"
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
	isFile := scope.GetKind() == kindFile
	var out []harmoniafeed.Change
	for _, c := range changes {
		isOtherBranch := isFile && c.Branch != "" && c.Branch != scope.GetBranch()
		switch {
		case c.Kind == harmoniafeed.KindReset:
			if !isOtherBranch && (c.Deleted || c.ResetFamily == "" || c.ResetFamily == source.Family && resetCovers(scope, c)) {
				return nil, true
			}
		case !slices.Contains(source.Kinds, c.Kind):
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

// resetCovers reports whether a bulk write changed the scope's file and language. A scope that is
// not a file has everything in its project.
func resetCovers(scope *harmoniav1.Scope, marker harmoniafeed.Change) bool {
	if scope.GetKind() != kindFile {
		return true
	}
	return (marker.ResetFileIDs == nil || slices.ContainsFunc(marker.ResetFileIDs, func(id string) bool {
		return strings.EqualFold(id, scope.GetFileId()) // a client may write a UUID in capitals
	})) &&
		(marker.ResetLocales == nil || slices.Contains(marker.ResetLocales, scope.GetLocale()))
}
