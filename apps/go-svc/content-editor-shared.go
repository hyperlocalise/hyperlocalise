package main

import "github.com/hyperlocalise/hyperlocalise/internal/contenteditor"

// The editor's access rules and saves live in internal/contenteditor, which Harmonia shares.
// These names keep the REST handlers readable.
type (
	dictionaryDB                    = contenteditor.DB
	dictionaryPool                  = contenteditor.Pool
	editorCatActivityRow            = contenteditor.ActivityRow
	editorCatActor                  = contenteditor.Actor
	editorCatCore                   = contenteditor.Editor
	editorCatComment                = contenteditor.Comment
	editorCatCommentInput           = contenteditor.CommentInput
	editorCatError                  = contenteditor.Error
	editorCatManualTranslationWrite = contenteditor.ManualTranslationWrite
	editorCatProject                = contenteditor.Project
	editorCatQaCheckInput           = contenteditor.QaCheckInput
	editorCatRevisionWrite          = contenteditor.RevisionWrite
	editorCatSaveGroupScope         = contenteditor.SaveGroupScope
	editorCatSegmentActivity        = contenteditor.SegmentActivity
	editorCatStatusInput            = contenteditor.StatusInput
	editorCatTranslation            = contenteditor.Translation
	editorCatTranslationInput       = contenteditor.TranslationInput
	editorCatTranslationSnapshot    = contenteditor.TranslationSnapshot
	editorCatValidationInput        = contenteditor.ValidationInput
	editorTaskScope                 = contenteditor.EditorTaskScope
	organizationActor               = contenteditor.OrganizationActor
	projectGrantAction              = contenteditor.ProjectGrantAction
	projectGrantScope               = contenteditor.ProjectGrantScope
	qaCheckSetting                  = contenteditor.QaCheckSetting
	sentBackOutcome                 = contenteditor.SentBackOutcome
)

const (
	activeOrgMembershipSQL           = contenteditor.ActiveOrgMembershipSQL
	editorCatMaxGroupSaveOccurrences = contenteditor.MaxGroupSaveOccurrences
	editorCatMaxHiddenBatch          = contenteditor.MaxHiddenBatch
	editorCatMaxOperationIDLength    = contenteditor.MaxOperationIDLength
	jobFollowUpTimeout               = contenteditor.JobFollowUpTimeout
	projectGrantApprove              = contenteditor.ProjectGrantApprove
	projectGrantEdit                 = contenteditor.ProjectGrantEdit
	projectGrantManage               = contenteditor.ProjectGrantManage
	projectGrantRead                 = contenteditor.ProjectGrantRead
	sentBackOutcomeField             = contenteditor.SentBackOutcomeField
	taskFileJoinSQL                  = contenteditor.TaskFileJoinSQL
	taskStepSQL                      = contenteditor.TaskStepSQL
)

var (
	addEditorCatVersionFields                = contenteditor.AddVersionFields
	canonicalEditorCatID                     = contenteditor.CanonicalID
	commentExcerpt                           = contenteditor.CommentExcerpt
	decodeEditorCatMentionIDs                = contenteditor.DecodeMentionIDs
	editorCatFailure                         = contenteditor.Failure
	editorCatGroupIdentitySQL                = contenteditor.GroupIdentitySQL
	editorCatLockedKeyIDs                    = contenteditor.LockedKeyIDs
	editorCatQaModes                         = contenteditor.QaModes
	editorCatRejectMissingPluralForms        = contenteditor.RejectMissingPluralForms
	editorCatRejectMustFix                   = contenteditor.RejectMustFix
	encodeRevisionQaCheck                    = contenteditor.EncodeRevisionQaCheck
	fileTaskSQL                              = contenteditor.FileTaskSQL
	filenameFromSourcePath                   = contenteditor.FilenameFromSourcePath
	formatEditorCatAuthor                    = contenteditor.FormatAuthor
	formatGlossaryTime                       = contenteditor.FormatGlossaryTime
	formatProjectManageAccessSQL             = contenteditor.FormatProjectManageAccessSQL
	formatProjectReadAccessSQL               = contenteditor.FormatProjectReadAccessSQL
	formatQaProjectTeamAccessSQL             = contenteditor.FormatQaProjectTeamAccessSQL
	grantRoleActions                         = contenteditor.GrantRoleActions
	insertEditorCatActivities                = contenteditor.InsertActivities
	isDictionaryTrimRune                     = contenteditor.IsDictionaryTrimRune
	isEditorCatAllFiles                      = contenteditor.IsAllFiles
	isUUID36                                 = contenteditor.IsUUID36
	issueProjectMemberSQL                    = contenteditor.IssueProjectMemberSQL
	loadEditorCatQaPolicy                    = contenteditor.LoadQaPolicy
	loadEditorTaskScope                      = contenteditor.LoadEditorTaskScope
	loadProjectGrantScope                    = contenteditor.LoadProjectGrantScope
	lockEditorCatKeys                        = contenteditor.LockKeys
	lockEditorCatTranslation                 = contenteditor.LockTranslation
	missingEditorCatProject                  = contenteditor.MissingProject
	normalizeDictionaryProjectID             = contenteditor.NormalizeDictionaryProjectID
	ownedFileTaskSQL                         = contenteditor.OwnedFileTaskSQL
	parseEditorCatUUID                       = contenteditor.ParseUUID
	projectGrantAccessSQL                    = contenteditor.ProjectGrantAccessSQL
	projectGrantAllLocalesAccessSQL          = contenteditor.ProjectGrantAllLocalesAccessSQL
	projectGrantLocaleAccessSQL              = contenteditor.ProjectGrantLocaleAccessSQL
	projectGrantAccessSQLParams              = contenteditor.ProjectGrantAccessSQLParams
	queryEditorCatGroupID                    = contenteditor.QueryGroupID
	recordEditorCatRevision                  = contenteditor.RecordRevision
	rejectProtectedEditorCatKeys             = contenteditor.RejectProtectedKeys
	requireTranslatorTaskKeys                = contenteditor.RequireTranslatorTaskKeys
	resolveAccessibleRecipients              = contenteditor.ResolveAccessibleRecipients
	resolveOrganizationActorAllowingVendorIf = contenteditor.ResolveOrganizationActorAllowingVendorIf
	runEditorCatQaCheck                      = contenteditor.RunQaCheck
	startImmediateNotificationEmails         = contenteditor.StartImmediateNotificationEmails
	taskStepExtra                            = contenteditor.TaskStepExtra
	translatorTaskKeyIDs                     = contenteditor.TranslatorTaskKeyIDs
	trimDictionaryInput                      = contenteditor.TrimDictionaryInput
	trimEditorCat                            = contenteditor.Trim
	uniqueEditorCatIDs                       = contenteditor.UniqueIDs
	userHasIssueProjectAccess                = contenteditor.UserHasIssueProjectAccess
	writeEditorCatManualTranslation          = contenteditor.WriteManualTranslation
)
