package runsvc

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
)

const markdownParityScopeMaxPasses = 3

// markdownParityRetryInput carries planning inputs for re-translating an entire MD/MDX
// scope after a composed AST parity failure.
type markdownParityRetryInput struct {
	cfg           *config.I18NConfig
	bucket        string
	group         string
	targetLocales []string
	sourcePaths   []string
	// translateSem is the run's translation budget while the worker pool is running; nil
	// means no gating.
	translateSem chan struct{}
}

func markdownParityFixContext(msgs []string) string {
	var b strings.Builder
	b.WriteString("The assembled markdown file failed structural parity with the source template (same rules as the CLI check command).\n")
	b.WriteString("Return only a translation for this segment. Do not add headings (#), lists, thematic break lines (---), fenced code blocks (```), or blockquote lines (>) unless the source segment already contains the same markdown line pattern.\n")
	b.WriteString("Preserve internal HLMDPH placeholder tokens exactly.\n\nDetails:\n")
	b.WriteString(strings.Join(msgs, "\n"))
	return b.String()
}

// retryMarkdownASTParityScope retranslates the segments that break the composed file's structure,
// with the parity messages as feedback, for up to markdownParityScopeMaxPasses passes. It
// retranslates only the segments found to cause the mismatch (see markdownParityCulprits), so a
// file whose other segments are reused translations (memory, machine translation, someone's
// edit) keeps them, and one broken segment costs one call rather than one per segment. Only when
// no segment can be singled out is the whole scope retranslated.
func (s *Service) retryMarkdownASTParityScope(ctx context.Context, in *markdownParityRetryInput, targetPath string, output stagedOutput, parityMsgs []string) error {
	if in == nil || in.cfg == nil {
		return errors.New("markdown parity retry: missing config")
	}
	if len(output.entries) == 0 {
		return errors.New("markdown parity retry: no staged entries")
	}
	tasks, _, err := s.planTasks(in.cfg, in.bucket, in.group, in.targetLocales, in.sourcePaths, nil, []FixMarkdownScope{{
		SourcePath:   output.sourcePath,
		TargetPath:   targetPath,
		TargetLocale: output.targetLocale,
	}})
	if err != nil {
		return err
	}
	if len(tasks) == 0 {
		return fmt.Errorf("markdown parity retry: no tasks planned for source=%q target=%q locale=%q", output.sourcePath, targetPath, output.targetLocale)
	}
	llmTasks, _ := partitionMTTasks(tasks)
	if len(llmTasks) == 0 {
		return fmt.Errorf("markdown parity retry: MT-translated output for %q failed structural validation against the source template and is not retried (%s)", targetPath, strings.Join(parityMsgs, "; "))
	}

	fixCtx := markdownParityFixContext(parityMsgs)
	mismatches := len(parityMsgs)
	var lastMarshalErr error
	for pass := 0; pass < markdownParityScopeMaxPasses; pass++ {
		retry, err := s.markdownParityCulprits(targetPath, output, llmTasks, mismatches)
		if err != nil {
			return err
		}
		if len(retry) == 0 {
			retry = llmTasks
		}
		for _, task := range retry {
			t := task
			materializeTaskPrompts(&t)
			if strings.TrimSpace(fixCtx) != "" {
				t.UserPrompt = strings.TrimSpace(t.UserPrompt) + "\n\n" + fixCtx
			}
			if err := acquireTranslateSem(ctx, in.translateSem); err != nil {
				return err
			}
			translated, err := s.translateWithRetry(ctx, t)
			releaseTranslateSem(in.translateSem)
			if err != nil {
				return err
			}
			output.entries[t.EntryKey] = translated
		}
		_, _, lastMarshalErr = s.marshalMarkdownTarget(targetPath, output.sourcePath, output.entries)
		if lastMarshalErr == nil {
			return nil
		}
		var pe *translationfileparser.MarkdownASTParityError
		if errors.As(lastMarshalErr, &pe) && len(pe.Messages) > 0 {
			fixCtx = markdownParityFixContext(pe.Messages)
			mismatches = len(pe.Messages)
			continue
		}
		return lastMarshalErr
	}
	return fmt.Errorf("markdown parity retry exhausted after %d passes: %w", markdownParityScopeMaxPasses, lastMarshalErr)
}

// markdownParityCulprits returns the tasks whose staged translation, put back to its source text,
// leaves the composed file with fewer than mismatches parity messages. The source text has the
// source's structure by definition, so a segment that lowers the count when reverted is one that
// breaks it. Parity messages describe the whole file, not segments, so this is how the retry
// finds what to retranslate; composing the file again per segment costs no model calls.
func (s *Service) markdownParityCulprits(targetPath string, output stagedOutput, tasks []Task, mismatches int) ([]Task, error) {
	var culprits []Task
	for _, task := range tasks {
		translated, ok := output.entries[task.EntryKey]
		if !ok || translated == task.SourceText {
			continue
		}
		trial := maps.Clone(output.entries)
		trial[task.EntryKey] = task.SourceText
		remaining := 0
		if _, _, err := s.marshalMarkdownTarget(targetPath, output.sourcePath, trial); err != nil {
			var pe *translationfileparser.MarkdownASTParityError
			if !errors.As(err, &pe) {
				return nil, err
			}
			remaining = len(pe.Messages)
		}
		if remaining < mismatches {
			culprits = append(culprits, task)
		}
	}
	return culprits, nil
}
