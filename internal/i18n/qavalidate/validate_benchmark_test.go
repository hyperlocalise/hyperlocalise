package qavalidate

import (
	"context"
	"fmt"
	"strconv"
	"testing"
)

func benchSegments(n int) []Segment {
	templates := []Segment{
		{SourceText: "Save changes", TargetText: "Enregistrer les modifications", SourcePath: "messages.json"},
		{
			SourceText: "Click <link>{action}</link> to see {count, plural, one {one message} other {# messages}} in your <b>{folder}</b>.",
			TargetText: "Cliquez sur <link>{action}</link> pour voir {count, plural, one {un message} other {# messages}} dans votre <b>{folder}</b>.",
			SourcePath: "messages.json",
		},
		{
			SourceText: "User %s has %d new messages in group %s.",
			TargetText: "L'utilisateur %s a %d nouveaux messages dans le groupe %s.",
			SourcePath: "messages.properties",
		},
		{SourceText: "Dashboard", TargetText: "Dashboard", SourcePath: "messages.json"},
		{
			SourceText: "<p>Your <strong>Save</strong> settings were updated on 3/5/2026.</p>",
			TargetText: "<p>Vos paramètres <strong>Save</strong> ont été mis à jour le 5/3/2026.</p>",
			SourcePath: "index.html",
			MaxLength:  80,
		},
	}
	segments := make([]Segment, n)
	for i := range segments {
		segment := templates[i%len(templates)]
		segment.ID = "seg-" + strconv.Itoa(i)
		segment.TargetLocale = "fr-FR"
		segments[i] = segment
	}
	return segments
}

func benchPolicy() Policy {
	policy := DefaultPolicy()
	policy.Checks["spelling"] = Setting{Enabled: false, Severity: "warning"}
	policy.Checks["numbers_mismatch"] = Setting{Enabled: true, Severity: "warning"}
	policy.Checks["punctuation_mismatch"] = Setting{Enabled: true, Severity: "warning"}
	policy.Checks["character_case_mismatch"] = Setting{Enabled: true, Severity: "warning"}
	policy.GlossaryTerms = []GlossaryTerm{
		{SourceTerm: "Save", TargetTerm: "Enregistrer", TargetLocale: "fr-FR"},
		{SourceTerm: "Dashboard", TargetTerm: "Tableau de bord", TargetLocale: "fr-FR"},
		{SourceTerm: "message", TargetTerm: "message", TargetLocale: "fr-FR", CaseSensitive: true},
		{SourceTerm: "Settings", TargetTerm: "Settings", TargetLocale: "fr-FR", Forbidden: true},
	}
	return policy
}

func BenchmarkValidateBatch(b *testing.B) {
	ctx := context.Background()
	policy := benchPolicy()

	for _, n := range []int{1, 10, 100} {
		segments := benchSegments(n)
		b.Run("Segments_"+strconv.Itoa(n), func(b *testing.B) {
			b.ReportAllocs()
			for b.Loop() {
				_, _ = ValidateBatch(ctx, segments, policy)
			}
		})
	}

	b.Run("DefaultPolicyNoSpelling/Segments_100", func(b *testing.B) {
		segments := benchSegments(100)
		defaults := DefaultPolicy()
		defaults.Checks["spelling"] = Setting{Enabled: false, Severity: "warning"}
		b.ReportAllocs()
		for b.Loop() {
			_, _ = ValidateBatch(ctx, segments, defaults)
		}
	})

	b.Run("SpellingUnsupportedLocale/Segments_100", func(b *testing.B) {
		segments := benchSegments(100)
		for i := range segments {
			segments[i].TargetLocale = "xx-XX"
		}
		spelling := benchPolicy()
		spelling.Checks["spelling"] = Setting{Enabled: true, Severity: "warning"}
		spelling.GlossaryTerms = nil
		b.ReportAllocs()
		for b.Loop() {
			_, _ = ValidateBatch(ctx, segments, spelling)
		}
	})
}

func BenchmarkGlossaryFindings(b *testing.B) {
	policy := benchPolicy()
	segments := benchSegments(5)

	matcher := newGlossaryMatcher(policy)

	for _, segment := range segments {
		b.Run(segment.SourcePath+"/"+segment.ID, func(b *testing.B) {
			b.ReportAllocs()
			for b.Loop() {
				_ = matcher.findings(segment)
			}
		})
	}
}

func BenchmarkPolicyValidate(b *testing.B) {
	policy := benchPolicy()
	b.ReportAllocs()
	for b.Loop() {
		_ = policy.Validate()
	}
}

// The time should depend on the string, not on how many terms the glossary holds.
func BenchmarkGlossaryFindingsByGlossarySize(b *testing.B) {
	for _, size := range []int{100, 1_000, 5_000, 20_000} {
		policy := Policy{Checks: map[string]Setting{"glossary_violation": {Enabled: true, Severity: "warning"}}}
		for i := range size {
			policy.GlossaryTerms = append(policy.GlossaryTerms, GlossaryTerm{
				SourceTerm: fmt.Sprintf("product%d name", i), TargetTerm: fmt.Sprintf("produit%d", i), TargetLocale: "fr",
			})
		}
		segment := Segment{
			SourceText:   "Add product42 name to your shopping cart and pay before the end of the day.",
			TargetText:   "Ajoutez l'article à votre panier et payez avant la fin de la journée.",
			TargetLocale: "fr-FR",
		}
		b.Run(fmt.Sprintf("terms=%d", size), func(b *testing.B) {
			matcher := newGlossaryMatcher(policy)
			b.ReportAllocs()
			for b.Loop() {
				if len(matcher.findings(segment)) != 1 {
					b.Fatal("expected one finding")
				}
			}
		})
		b.Run(fmt.Sprintf("build/terms=%d", size), func(b *testing.B) {
			b.ReportAllocs()
			for b.Loop() {
				_ = newGlossaryMatcher(policy)
			}
		})
	}
}
