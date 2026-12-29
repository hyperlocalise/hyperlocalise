// Package straytext reads what a project lets its translations hold in another writing system: the
// target terms of its glossaries and the names in its instructions. The stray text check leaves
// those alone, as the translator does.
package straytext

import (
	"context"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/answercheck"
	"github.com/jackc/pgx/v5"
)

// DB is a pgx pool or transaction.
type DB interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
	QueryRow(context.Context, string, ...any) pgx.Row
}

// Allowed is what a translation may hold.
type Allowed struct {
	Terms        []string
	Instructions string
}

// Project reads a project's allowances, once for each locale. It is not safe for concurrent use.
type Project struct {
	db                        DB
	organizationID, projectID string
	byLocale                  map[string]Allowed
}

// ForProject returns the allowances of a project. It reads nothing yet.
func ForProject(db DB, organizationID, projectID string) *Project {
	return &Project{db: db, organizationID: organizationID, projectID: projectID, byLocale: map[string]Allowed{}}
}

// For returns what applies to a translation. Few translations have anything to allow, so the
// database is read only for one that the check would report.
func (p *Project) For(ctx context.Context, locale, source, text string) (Allowed, error) {
	problem := answercheck.Check(answercheck.Input{Locale: locale, Source: source, Text: text})
	if problem == nil || problem.Reason != answercheck.ReasonWrongScript && problem.Reason != answercheck.ReasonStraySymbols {
		return Allowed{}, nil
	}
	if allowed, ok := p.byLocale[locale]; ok {
		return allowed, nil
	}
	var allowed Allowed
	var sourceLocale string
	if err := p.db.QueryRow(ctx, `select translation_context, coalesce(nullif(trim(source_locale), ''), 'en') from projects where id = $1 and organization_id = $2`,
		p.projectID, p.organizationID).Scan(&allowed.Instructions, &sourceLocale); err != nil {
		return Allowed{}, fmt.Errorf("read project instructions: %w", err)
	}
	pairs, err := promptctx.ListGlossaryTermsForProject(ctx, p.db, promptctx.ProjectGlossaryQuery{
		OrganizationID: p.organizationID, ProjectID: p.projectID, SourceLocale: sourceLocale, TargetLocales: []string{locale},
	})
	if err != nil {
		return Allowed{}, fmt.Errorf("read glossary terms: %w", err)
	}
	for _, pair := range pairs {
		if !pair.Forbidden {
			allowed.Terms = append(append(allowed.Terms, pair.TargetTerm), pair.AcceptedTargetTerms...)
		}
	}
	p.byLocale[locale] = allowed
	return allowed, nil
}
