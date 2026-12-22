package main

import "github.com/hyperlocalise/hyperlocalise/internal/contenteditor"

// Shared editor names only the tests use.
type (
	editorCatQaReport       = contenteditor.QaReport
	projectGrantActionScope = contenteditor.ProjectGrantActionScope
	projectGrantEntry       = contenteditor.ProjectGrantEntry
	qaCheckLocaleSetting    = contenteditor.QaCheckLocaleSetting
	revisionQaCheck         = contenteditor.RevisionQaCheck
	revisionQaFailure       = contenteditor.RevisionQaFailure
	sentBackTaskCandidate   = contenteditor.SentBackTaskCandidate
)

const (
	commentExcerptMaxLength = contenteditor.CommentExcerptMaxLength
	editorCatMaxMentions    = contenteditor.MaxMentions
	maxRevisionQaFailures   = contenteditor.MaxRevisionQaFailures
	maxRevisionQaFieldRunes = contenteditor.MaxRevisionQaFieldRunes
)

var (
	buildProjectGrantScope       = contenteditor.BuildProjectGrantScope
	holdTranslatorSaveToTasks    = contenteditor.HoldTranslatorSaveToTasks
	intersectEditorCatIDs        = contenteditor.IntersectIDs
	normalizeEditorCatMentionIDs = contenteditor.NormalizeMentionIDs
	pickSentBackTask             = contenteditor.PickSentBackTask
	sanitizeRevisionQaFailures   = contenteditor.SanitizeRevisionQaFailures
	sentBackTaskReopenedPayload  = contenteditor.SentBackTaskReopenedPayload
	threadRootID                 = contenteditor.ThreadRootID
)
