package filealign

import (
	"errors"
	"fmt"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func file(name, locale, content string) File {
	return File{Name: name, Locale: locale, Content: []byte(content)}
}

func TestAlignPairsKeyedFilesByKey(t *testing.T) {
	rows, err := Align(
		file("en.json", "en-US", `{"title":"Welcome","brand":"Acme","new":"Just added","order":"Orders"}`),
		file("fr.json", "fr-FR", `{"order":"Commandes","title":"Bienvenue","brand":"Acme","old":"Ancien"}`),
		SegmentationParagraph,
	)
	require.NoError(t, err)
	require.Equal(t, []Row{
		{Key: "title", Source: "Welcome", Target: "Bienvenue"},
		{Key: "brand", Source: "Acme", Target: "Acme", Check: true},
		{Key: "new", Source: "Just added", Check: true},
		{Key: "order", Source: "Orders", Target: "Commandes"},
		{Key: "old", Target: "Ancien", Check: true},
	}, rows)
}

func TestAlignPairsKeyedFilesOfDifferentFormats(t *testing.T) {
	rows, err := Align(
		file("en.yaml", "en", "home:\n  title: Welcome\n"),
		file("fr.json", "fr", `{"home":{"title":"Bienvenue"}}`),
		SegmentationParagraph,
	)
	require.NoError(t, err)
	require.Equal(t, []Row{{Key: "home.title", Source: "Welcome", Target: "Bienvenue"}}, rows)
}

const guideEN = `# Getting started

Install the app on your phone. Then sign in with your work account.

You can invite up to 25 people to a workspace.

If you need help, write to our support team and they will answer within one day.

## Billing

Invoices are sent on the first day of each month.
`

// guideFR leaves out the paragraph about inviting people and splits the one about help.
const guideFR = `# Premiers pas

Installez l’application sur votre téléphone. Connectez-vous ensuite avec votre compte professionnel.

Si vous avez besoin d’aide, écrivez à notre équipe d’assistance et elle vous répondra sous un jour.

## Facturation

Les factures sont envoyées le premier jour de chaque mois.
`

func TestAlignDocumentsSkipsAMissingParagraph(t *testing.T) {
	rows, err := Align(file("en.md", "en-US", guideEN), file("fr.md", "fr-FR", guideFR), SegmentationParagraph)
	require.NoError(t, err)
	require.Len(t, rows, 6)
	require.Equal(t, "Getting started", rows[0].Source)
	require.Equal(t, "Premiers pas", rows[0].Target)
	require.Equal(t, Row{Source: "You can invite up to 25 people to a workspace.", Check: true}, rows[2])
	require.Contains(t, rows[3].Source, "support team")
	require.Contains(t, rows[3].Target, "assistance")
	require.Equal(t, "Facturation", rows[4].Target)
	require.Contains(t, rows[5].Target, "factures")
	for _, i := range []int{0, 1, 3, 4, 5} {
		require.False(t, rows[i].Check, "%+v", rows[i])
	}
}

func TestAlignDocumentsBySentence(t *testing.T) {
	rows, err := Align(file("en.md", "en-US", guideEN), file("fr.md", "fr-FR", guideFR), SegmentationSentence)
	require.NoError(t, err)
	require.Contains(t, rows, Row{Source: "Install the app on your phone.", Target: "Installez l’application sur votre téléphone."})
	require.Contains(t, rows, Row{Source: "Then sign in with your work account.", Target: "Connectez-vous ensuite avec votre compte professionnel."})
}

func TestAlignSplitsJapaneseSentences(t *testing.T) {
	rows, err := Align(
		file("en.txt", "en-US", "Install the app on your phone. Then sign in with your work account."),
		file("ja.txt", "ja-JP", "スマートフォンにアプリをインストールします。次に、仕事用アカウントでサインインします。"),
		SegmentationSentence,
	)
	require.NoError(t, err)
	require.Equal(t, []string{
		"スマートフォンにアプリをインストールします。", "次に、仕事用アカウントでサインインします。",
	}, []string{rows[0].Target, rows[1].Target})
}

func TestAlignTextsJoinsSplitTexts(t *testing.T) {
	groups := alignTexts(
		[]string{
			"The first paragraph is short.",
			"This longer paragraph explains the whole feature in one go, and it also says who may use it and when that is allowed.",
			"The last paragraph has 3 words.",
		},
		[]string{
			"Der erste Absatz ist kurz.",
			"Dieser längere Absatz erklärt die gesamte Funktion auf einmal.",
			"Er sagt auch, wer sie nutzen darf und wann das erlaubt ist.",
			"Der letzte Absatz hat 3 Wörter.",
		},
		sentenceShapes,
	)
	require.Len(t, groups, 3)
	require.Len(t, groups[1].target, 2)
	require.True(t, groups[1].check)
	require.False(t, groups[2].check)
}

func TestAlignTextsKeepsEveryTextOnce(t *testing.T) {
	for _, sizes := range [][2]int{{1, 5000}, {5000, 1}, {3, 1200}, {900, 1500}, {1, 1}, {0, 3}, {3, 0}} {
		source, target := make([]string, sizes[0]), make([]string, sizes[1])
		for i := range source {
			source[i] = fmt.Sprintf("Source text number %d", i)
		}
		for i := range target {
			target[i] = fmt.Sprintf("Texte cible numéro %d", i)
		}
		var gotSource, gotTarget []string
		for _, g := range alignTexts(source, target, paragraphShapes) {
			gotSource, gotTarget = append(gotSource, g.source...), append(gotTarget, g.target...)
		}
		require.ElementsMatch(t, source, gotSource, sizes)
		require.ElementsMatch(t, target, gotTarget, sizes)
	}
}

func TestAlignRefusesFilesItCannotPair(t *testing.T) {
	document, keyed := file("a.md", "en", "Text"), file("a.json", "en", `{"a":"Text"}`)
	_, err := Align(document, keyed, SegmentationParagraph)
	require.ErrorIs(t, err, ErrDifferentKinds)

	_, err = Align(file("a.exe", "en", "x"), document, SegmentationParagraph)
	require.ErrorIs(t, err, ErrUnsupported)

	_, err = Align(document, file("b.md", "fr", "\n"), SegmentationParagraph)
	require.ErrorIs(t, err, ErrNoText)
	var fileErr *FileError
	require.True(t, errors.As(err, &fileErr))
	require.Equal(t, "target", fileErr.Side)

	_, err = Align(file("a.json", "en", `{`), keyed, SegmentationParagraph)
	require.ErrorAs(t, err, &fileErr)
	require.Equal(t, "source", fileErr.Side)

	_, err = Align(file("a.md", "en", strings.Repeat("Text\n\n", MaxDocumentTexts+1)), document, SegmentationParagraph)
	require.ErrorIs(t, err, ErrTooManySegments)
}

func BenchmarkAlignLongDocuments(b *testing.B) {
	source, target := make([]string, MaxDocumentTexts), make([]string, MaxDocumentTexts-600)
	for i := range source {
		source[i] = fmt.Sprintf("Paragraph %d says %s", i, strings.Repeat("something ", i%17))
	}
	for i := range target {
		target[i] = fmt.Sprintf("Le paragraphe %d dit %s", i, strings.Repeat("quelque chose ", i%17))
	}
	for b.Loop() {
		alignTexts(source, target, paragraphShapes)
	}
}
