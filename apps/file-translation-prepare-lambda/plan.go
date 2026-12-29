package main

import (
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/answercheck"
)

const (
	// chunkSize is how many strings one chunk asks the model for
	// (FILE_TRANSLATION_PIPELINE_CHUNK_SIZE). One chunk Lambda invocation translates one chunk.
	chunkSize = 40
	// progressEvents is about how many locale_progress events a job writes across its locales
	// (FILE_TRANSLATION_PIPELINE_PROGRESS_EVENTS).
	progressEvents = 300
	// largeFileStringCount is the string count from which locales are prepared one at a time,
	// and preparationConcurrency how many are prepared at once below it
	// (filePreparationConcurrency).
	largeFileStringCount         = 2_000
	preparationConcurrency       = 4
	largeFilePreparationParallel = 1
)

// Segment statuses prepare writes (FileTranslationSegmentStatus).
const (
	segmentPending   = "pending"
	segmentPrefilled = "prefilled"
	segmentReview    = "review"
	segmentHeld      = "held"
)

// segmentRow is one string's starting state in one locale (PipelineSegmentInput).
type segmentRow struct {
	Key    string
	Status string
	// Origin is "" for none (stored as null).
	Origin          string
	Text            *string
	TMScore         *int
	Approved        bool
	Locked          bool
	ProjectApproved bool
	GlossaryRetried bool
}

// localeSegments is one locale's prepared strings and what preparePipelineLocaleStep counts.
type localeSegments struct {
	Rows []segmentRow
	// ReusedCount are strings filled from the memory, the project or a copy that passed their
	// check (prefilled or review).
	ReusedCount  int
	PendingCount int
	// SettledCount are the strings the chunk Lambda counts as settled for progress: prefilled,
	// review and held.
	SettledCount int
	// HeldCount are the strings left for people: AI fill is off, or reused text broke a term of a
	// strict glossary. SettledCount includes them.
	HeldCount int
	// SavedKeys are the reused strings the project already has this translation of. They were
	// counted in Reports when they were saved, so they are not work for this job.
	SavedKeys []string
	// Feedback holds the capped retry lines for reused text that failed its check: the
	// locale's chunk prompts carry them.
	Feedback []string
	// NotReused are the saved texts that are not a translation. They stay as they are where they
	// are saved.
	NotReused []rejectedText
}

// rejectedText is a saved text this job does not use.
type rejectedText struct {
	Key    string
	Reason answercheck.Reason
}

// buildLocaleSegments checks each reused string like a model answer and gives every string its
// starting state, as preparePipelineLocaleStep does after planning the pre-translation: a reused
// text that breaks a custom placeholder or a glossary term goes to the model with feedback, one
// that still breaks a glossary term in a strict project is held, and the rest are kept. A memory
// text that is not a translation, such as one with stray text in another script, is not used
// either; what the project itself already has is never checked for that or changed.
func buildLocaleSegments(entries []projecttm.SourceEntry, prepared projecttm.LocaleResult, locale string, glossaryTerms []promptctx.GlossaryTerm, placeholderPatterns []string, strictTerminology, aiFill bool) localeSegments {
	sources := make(map[string]string, len(entries))
	for _, entry := range entries {
		sources[entry.Key] = entry.SourceText
	}
	out := localeSegments{Rows: make([]segmentRow, 0, len(prepared.Strings))}
	allowedTerms := promptctx.TargetTerms(glossaryTerms)
	var feedback []string
	held := func(key string) segmentRow {
		text := sources[key]
		out.SettledCount++
		out.HeldCount++
		return segmentRow{Key: key, Status: segmentHeld, Origin: projecttm.OriginSource, Text: &text}
	}
	for _, prefill := range prepared.Strings {
		key := prefill.Key
		switch {
		case prefill.Held:
			out.Rows = append(out.Rows, held(key))
			continue
		case prefill.Pending():
			out.PendingCount++
			out.Rows = append(out.Rows, segmentRow{Key: key, Status: segmentPending})
			continue
		}
		if !prefill.InProject && !prefill.ProjectApproved {
			if problem := answercheck.Check(answercheck.Input{
				Locale: locale, Source: sources[key], Text: prefill.Text, AllowedTerms: allowedTerms,
			}); problem != nil {
				out.NotReused = append(out.NotReused, rejectedText{Key: key, Reason: problem.Reason})
				if !aiFill {
					out.Rows = append(out.Rows, held(key))
					continue
				}
				out.PendingCount++
				out.Rows = append(out.Rows, segmentRow{Key: key, Status: segmentPending})
				continue
			}
		}
		checked := promptctx.CheckAnswer(promptctx.AnswerInput{
			Locale:              locale,
			SourceText:          sources[key],
			TranslatedText:      prefill.Text,
			ApprovedText:        prefill.ApprovedText,
			GlossaryTerms:       glossaryTerms,
			PlaceholderPatterns: placeholderPatterns,
			StrictTerminology:   strictTerminology,
		})
		switch checked.Outcome {
		case promptctx.OutcomeRetry:
			// The model translates it instead, told what the reused text got wrong.
			feedback = append(feedback, checked.Feedback...)
			out.PendingCount++
			out.Rows = append(out.Rows, segmentRow{Key: key, Status: segmentPending, GlossaryRetried: checked.GlossaryFailed})
			continue
		case promptctx.OutcomeHold:
			out.Rows = append(out.Rows, held(key))
			continue
		}
		review := checked.Outcome == promptctx.OutcomeReview
		status := segmentPrefilled
		if review {
			status = segmentReview
		}
		text := prefill.Text
		out.ReusedCount++
		if prefill.InProject {
			out.SavedKeys = append(out.SavedKeys, key)
		}
		out.SettledCount++
		out.Rows = append(out.Rows, segmentRow{
			Key:             key,
			Status:          status,
			Origin:          prefill.Origin,
			Text:            &text,
			TMScore:         prefill.TMScore,
			Approved:        !review && prefill.Approved,
			Locked:          !review && prefill.Locked,
			ProjectApproved: prefill.ProjectApproved,
			GlossaryRetried: checked.GlossaryFailed,
		})
	}
	out.Feedback = promptctx.CapFeedback(feedback)
	return out
}

// pendingItem is one string waiting for the model.
type pendingItem struct {
	Key        string
	SourceText string
}

// planChunks splits a locale's pending strings, in file order, into chunks
// (planFileTranslationChunks).
func planChunks(pending []pendingItem, size int) [][]pendingItem {
	size = max(size, 1)
	chunks := make([][]pendingItem, 0, (len(pending)+size-1)/size)
	for offset := 0; offset < len(pending); offset += size {
		chunks = append(chunks, pending[offset:min(offset+size, len(pending))])
	}
	return chunks
}

// chunkOrdinal is a chunk's position in the job: locales take turns, so every locale moves from
// the start (planPipelineRound).
func chunkOrdinal(chunkIndex, localeIndex, localeCount int) int {
	return chunkIndex*localeCount + localeIndex
}

// progressStep is how many strings a locale moves between progress events, so a job writes
// about progressEvents of them whatever its size (fileTranslationPipelineProgressStep).
func progressStep(stringCount, localeCount int) int {
	total := stringCount * max(1, localeCount)
	return max(1, (total+progressEvents-1)/progressEvents)
}

// preparationParallelism is how many locales are prepared against the memory at once
// (filePreparationConcurrency).
func preparationParallelism(stringCount int) int {
	if stringCount >= largeFileStringCount {
		return largeFilePreparationParallel
	}
	return preparationConcurrency
}

// chunkPrompt is what a chunk's system prompt is built from. It keeps only the glossary terms
// the chunk's own strings use, so a large glossary is not copied into every chunk row; the chunk
// Lambda's prompt and answer check give the same result with the filtered terms.
func chunkPrompt(context promptctx.SandboxContext, locale string, items []pendingItem, instructions string, placeholderPatterns, feedback []string) promptctx.ChunkPrompt {
	sourceTexts := make([]string, len(items))
	for i, item := range items {
		sourceTexts[i] = item.SourceText
	}
	if placeholderPatterns == nil {
		placeholderPatterns = []string{}
	}
	return promptctx.ChunkPrompt{
		Context:             promptctx.ChunkContext(context, locale, sourceTexts),
		Locale:              locale,
		SourceTexts:         sourceTexts,
		Instructions:        instructions,
		PlaceholderPatterns: placeholderPatterns,
		Feedback:            feedback,
	}
}
