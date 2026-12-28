"use client";

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { contentLang } from "@/lib/i18n/content-language";
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import { RevisionDiffText } from "@/packages/strings/showing-messages/changed-message-text";
import {
  EyeSlashIcon,
  FilesIcon,
  FileTextIcon,
  FunnelSimpleIcon,
  MagnifyingGlassIcon,
  PencilSimpleIcon,
  TextTIcon,
  TranslateIcon,
} from "@phosphor-icons/react";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { isComposing } from "@ui-sdk/core";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { DoneIcon, PadlockIcon, NeedsReviewIcon, QaIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { FormDialog } from "@/components/ui/form-dialog";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { OptionCheckbox, OptionInput, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { ResultList } from "@/components/ui/result-list";
import { Text } from "@/components/ui/typography";
import {
  SelectionResultNotice,
  useSelectionResult,
  type SelectionResult,
} from "@/components/ui/selection-result";
import {
  failureReason,
  useContentEditorFailures,
} from "@/packages/content-editor/showing-failures/failures";
import { useContentEditorResults } from "@/packages/content-editor/showing-results/use-results";
import type {
  ContentEditorFindIn,
  ContentEditorReplaceMatch,
  ContentEditorReplacePreview,
  ContentEditorReplaceSkipped,
  ContentEditorReplaceSkipReason,
} from "./find-replace";

import {
  countContentEditorReplaceSkipped,
  defaultContentEditorFindReplaceInput,
  InvalidFindPatternError,
  replaceableContentEditorMatchIds,
  type ContentEditorFindReplaceHandlers,
  type ContentEditorFindReplaceInput,
  type ContentEditorFindReplaceScope,
} from "./find-replace";
import { contentEditorFindReplaceMessages as messages } from "./find-replace-dialog.messages";

const SCOPE_LABELS: Record<ContentEditorFindReplaceScope, MessageDescriptor> = {
  file: messages.scopeFile,
  allFiles: messages.scopeAllFiles,
  filtered: messages.scopeFiltered,
};

const SKIP_LABELS: Record<ContentEditorReplaceSkipReason, MessageDescriptor> = {
  locked: messages.skipReasonLocked,
  hidden: messages.skipReasonHidden,
  approved: messages.skipReasonApproved,
  qa: messages.skipReasonQa,
  sourceReview: messages.skipReasonSourceReview,
};

const SKIP_REASONS = ["locked", "hidden", "approved", "sourceReview", "qa"] as const;

const SKIP_ICONS: Record<ContentEditorReplaceSkipReason, ReactNode> = {
  locked: <PadlockIcon aria-hidden />,
  hidden: <EyeSlashIcon aria-hidden />,
  approved: <DoneIcon aria-hidden className="text-success" />,
  sourceReview: <NeedsReviewIcon aria-hidden className="text-warning" />,
  qa: <QaIcon aria-hidden className="text-destructive" />,
};

const FIND_IN_ICONS: Record<ContentEditorFindIn, ReactNode> = {
  target: <TranslateIcon aria-hidden className="size-4" />,
  source: <TextTIcon aria-hidden className="size-3.5" />,
};

const SCOPE_ICONS: Record<ContentEditorFindReplaceScope, ReactNode> = {
  file: <FileTextIcon aria-hidden className="size-4" />,
  allFiles: <FilesIcon aria-hidden className="size-3.5" />,
  filtered: <FunnelSimpleIcon aria-hidden className="size-3.5" />,
};

const FIND_IN_OPTIONS: readonly ContentEditorFindIn[] = ["target", "source"];

type Busy = "find" | "replace" | null;

export function ContentEditorFindReplaceDialog({
  open,
  onOpenChange,
  locale,
  handlers,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locale: string;
  handlers: ContentEditorFindReplaceHandlers;
}) {
  const intl = useIntl();
  const [input, setInput] = useState<ContentEditorFindReplaceInput>(() => ({
    ...defaultContentEditorFindReplaceInput,
    scope: handlers.scopes[0] ?? "filtered",
  }));
  const [preview, setPreview] = useState<ContentEditorReplacePreview | null>(null);
  // The input the preview was found with; a replace always uses it, not later edits.
  const [previewInput, setPreviewInput] = useState<ContentEditorFindReplaceInput | null>(null);
  const [index, setIndex] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const done = useSelectionResult();
  const results = useContentEditorResults();
  const failures = useContentEditorFailures();
  const [failure, setFailure] = useState<MessageDescriptor | null>(null);
  const [invalidPattern, setInvalidPattern] = useState(false);

  const isOpen = useRef(open);
  const onClosed = useEffectEvent(() => {
    // A replace can still be undone once the dialog is closed, so the list says it from then on.
    if (done.shown) results.showOnPage(done.shown);
    done.clear();
  });
  useEffect(() => {
    isOpen.current = open;
    if (!open) {
      onClosed();
      setPreview(null);
      setPreviewInput(null);
      setConfirming(false);
      setFailure(null);
      setInvalidPattern(false);
      setIndex(0);
    }
  }, [open]);

  const scopes = handlers.scopes;
  const scope = scopes.includes(input.scope) ? input.scope : (scopes[0] ?? "filtered");

  const update = (patch: Partial<ContentEditorFindReplaceInput>) => {
    setInput((current) => ({ ...current, ...patch }));
    setPreview(null);
    setPreviewInput(null);
    setConfirming(false);
    clearProblems();
    setIndex(0);
    done.clear();
  };

  const clearProblems = () => {
    setFailure(null);
    setInvalidPattern(false);
  };

  const showProblem = (caught: unknown, fallback: MessageDescriptor) => {
    if (caught instanceof InvalidFindPatternError) setInvalidPattern(true);
    else setFailure(fallback);
  };

  const runFind = async (findInput: ContentEditorFindReplaceInput) => {
    if (!findInput.find || busy) {
      return;
    }
    setBusy("find");
    clearProblems();
    setConfirming(false);
    try {
      const result = await handlers.preview(findInput);
      setPreview(result);
      setPreviewInput(findInput);
      setIndex(0);
    } catch (caught) {
      setPreview(null);
      setPreviewInput(null);
      showProblem(caught, messages.findFailed);
    } finally {
      setBusy(null);
    }
  };

  const undo = handlers.undo;
  /** From this dialog or, once it is closed, from the list. */
  const undoReplace = async (operationId: string) => {
    if (!undo) return;
    const say = (result: SelectionResult) =>
      isOpen.current ? done.show(result) : results.showOnPage(result);
    done.clear();
    results.clear();
    clearProblems();
    try {
      await undo(operationId);
      say({ title: intl.formatMessage(messages.undone) });
      // The strings match again.
      if (isOpen.current && previewInput) await runFind(previewInput);
    } catch (caught) {
      const title = intl.formatMessage(messages.undoFailed);
      if (isOpen.current) setFailure(messages.undoFailed);
      else failures.showOnPage({ title, reason: failureReason(caught) });
    }
  };
  const showReplaced = (replacedCount: number, skipped: number, operationId?: string) =>
    done.show({
      title: intl.formatMessage(messages.replaced, { count: replacedCount }),
      reasons:
        skipped > 0
          ? [intl.formatMessage(messages.replacedSkipped, { count: skipped })]
          : undefined,
      action:
        operationId && undo
          ? {
              label: intl.formatMessage(messages.undo),
              onClick: () => void undoReplace(operationId),
            }
          : undefined,
    });

  const replaceIds = async (ids: string[]) => {
    if (!previewInput || ids.length === 0 || busy) {
      return null;
    }
    setBusy("replace");
    clearProblems();
    try {
      const result = await handlers.apply(previewInput, ids);
      showReplaced(
        result.replacedCount,
        countContentEditorReplaceSkipped(result.skipped),
        result.operationId,
      );
      return result;
    } catch (caught) {
      showProblem(caught, messages.replaceFailed);
      return null;
    } finally {
      setBusy(null);
    }
  };

  const matches = preview?.matches ?? [];
  const current: ContentEditorReplaceMatch | undefined = matches[index];
  const replaceableIds = preview ? replaceableContentEditorMatchIds(preview) : [];
  const canReplaceCurrent =
    Boolean(preview?.canReplace) && current?.replacedText !== undefined && !current?.skip;

  const replaceCurrent = async () => {
    if (!current) {
      return;
    }
    const result = await replaceIds([current.externalStringId]);
    if (!result || !preview) {
      return;
    }
    if (result.replacedCount === 0) {
      // Left alone (changed or locked since the find): keep it listed and move on.
      setIndex((value) => Math.min(value + 1, matches.length - 1));
      return;
    }
    // The replaced string leaves the list; the next match takes its place.
    const remaining = matches.filter(
      (match) => match.externalStringId !== current.externalStringId,
    );
    setPreview({
      ...preview,
      matches: remaining,
      replaceableCount: Math.max(0, preview.replaceableCount - result.replacedCount),
    });
    setIndex((value) => Math.min(value, Math.max(0, remaining.length - 1)));
  };

  const replaceAll = async () => {
    const result = await replaceIds(replaceableIds);
    setConfirming(false);
    if (result && previewInput) {
      // Find again: what is left, including matches past the listed ones.
      await runFind(previewInput);
    }
  };

  const replaceDisabledReason = preview
    ? input.findIn === "source"
      ? messages.sourceOnly
      : !preview.canReplace
        ? messages.cannotEdit
        : null
    : null;

  const skippedCount = preview?.canReplace ? countContentEditorReplaceSkipped(preview.skipped) : 0;
  const canReplaceAll = replaceableIds.length > 0;
  const find = () => {
    done.clear();
    void runFind({ ...input, scope });
  };
  /** Enter only looks again, because a replace changes many strings. */
  const findOnEnter = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.metaKey || event.ctrlKey || isComposing(event)) return;
    event.preventDefault();
    find();
  };

  return (
    <>
      <FormDialog
        open={open}
        onOpenChange={onOpenChange}
        title={<FormattedMessage {...messages.title} />}
        description={
          <FormattedMessage
            {...messages.description}
            values={{ locale: <Language locale={locale} /> }}
          />
        }
        showDescription
        // Closing loses only what was looked for.
        hasChanges={false}
        failure={
          failure ? (
            <FailureNotice title={intl.formatMessage(failure)} onDismiss={() => setFailure(null)} />
          ) : done.shown ? (
            <SelectionResultNotice result={done.shown} onDismiss={done.clear} />
          ) : null
        }
        warning={preview?.truncated ? <FormattedMessage {...messages.truncated} /> : null}
        note={
          preview?.stringCount === 0 ? (
            <FormattedMessage {...messages.noMatches} />
          ) : replaceDisabledReason ? (
            <FormattedMessage {...replaceDisabledReason} />
          ) : null
        }
        submitIcon={canReplaceAll ? undefined : <MagnifyingGlassIcon data-icon="inline-start" />}
        submitLabel={
          canReplaceAll ? (
            <FormattedMessage {...messages.replaceAll} values={{ count: replaceableIds.length }} />
          ) : (
            <FormattedMessage {...messages.find} />
          )
        }
        submitDisabled={!input.find}
        pending={busy !== null}
        onSubmit={() => {
          if (canReplaceAll) setConfirming(true);
          else find();
        }}
      >
        <OptionRow
          label={<FormattedMessage {...messages.findLabel} />}
          error={invalidPattern ? <FormattedMessage {...messages.invalidPattern} /> : null}
        >
          <OptionInput
            autoFocus
            width="full"
            label={intl.formatMessage(messages.findLabel)}
            icon={<MagnifyingGlassIcon />}
            value={input.find}
            maxLength={256}
            onKeyDown={findOnEnter}
            onValueChange={(value) => update({ find: value })}
          />
        </OptionRow>
        <OptionRow label={<FormattedMessage {...messages.replaceLabel} />}>
          <OptionInput
            width="full"
            label={intl.formatMessage(messages.replaceLabel)}
            icon={<PencilSimpleIcon />}
            value={input.replace}
            maxLength={1024}
            disabled={input.findIn === "source"}
            onKeyDown={findOnEnter}
            onValueChange={(value) => update({ replace: value })}
          />
        </OptionRow>
        <OptionRow label={<FormattedMessage {...messages.findInLabel} />}>
          <OptionSelect
            label={intl.formatMessage(messages.findInLabel)}
            value={input.findIn}
            onValueChange={(findIn) => update({ findIn })}
            options={FIND_IN_OPTIONS.map((value) => ({
              value,
              label: intl.formatMessage(
                value === "target" ? messages.findInTarget : messages.findInSource,
              ),
              icon: FIND_IN_ICONS[value],
            }))}
          />
        </OptionRow>
        <OptionRow label={<FormattedMessage {...messages.scopeLabel} />}>
          <OptionSelect
            label={intl.formatMessage(messages.scopeLabel)}
            value={scope}
            onValueChange={(value) => update({ scope: value })}
            options={scopes.map((value) => ({
              value,
              label: intl.formatMessage(SCOPE_LABELS[value]),
              icon: SCOPE_ICONS[value],
            }))}
          />
        </OptionRow>
        <OptionRow label={<FormattedMessage {...messages.optionsLabel} />}>
          {(["matchCase", "wholeWord", "regex"] as const).map((option) => (
            <OptionCheckbox
              key={option}
              checked={input[option]}
              onCheckedChange={(checked) => update({ [option]: checked })}
            >
              <FormattedMessage {...messages[option]} />
            </OptionCheckbox>
          ))}
        </OptionRow>

        <Box aria-live="polite">
          {preview && preview.stringCount > 0 ? (
            <Rows spacing="1.5u">
              <ResultList
                lines={[
                  {
                    id: "found",
                    status: canReplaceAll ? "done" : "stopped",
                    text: (
                      <>
                        <FormattedMessage
                          {...messages.summary}
                          values={{ stringCount: preview.stringCount }}
                        />{" "}
                        {preview.canReplace ? (
                          <FormattedMessage
                            {...messages.replaceableSummary}
                            values={{ count: preview.replaceableCount }}
                          />
                        ) : null}
                      </>
                    ),
                  },
                  ...(skippedCount > 0
                    ? [
                        {
                          id: "skipped",
                          status: "stopped" as const,
                          text: (
                            <FormattedMessage
                              {...messages.leftAlone}
                              values={{ count: skippedCount }}
                            />
                          ),
                          detail: <SkippedReasons skipped={preview.skipped} />,
                        },
                      ]
                    : []),
                ]}
              />
              {current ? (
                <Box
                  display="grid"
                  spacing="1u"
                  borderRadius="medium"
                  border="standard"
                  padding="1.5u"
                  data-testid="find-replace-current"
                >
                  <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
                    <Text size="xsmall" tone="subtle">
                      <FormattedMessage
                        {...messages.matchPosition}
                        values={{ current: index + 1, total: matches.length }}
                      />
                    </Text>
                    <Row spacing="0.5u" width="auto">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy !== null || index >= matches.length - 1}
                        onClick={() => setIndex((value) => Math.min(value + 1, matches.length - 1))}
                      >
                        <FormattedMessage {...messages.skip} />
                      </Button>
                      {preview.canReplace ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy !== null || !canReplaceCurrent}
                          onClick={() => void replaceCurrent()}
                        >
                          <FormattedMessage {...messages.replace} />
                        </Button>
                      ) : null}
                    </Row>
                  </Row>
                  <Row
                    spacing="1u"
                    alignY="center"
                    textSize="xsmall"
                    textTone="subtle"
                    minWidth="0"
                  >
                    <FileKindIcon path={current.sourcePath} size="small" />
                    <Text tagName="span" minWidth="0" breakBehavior="anywhere" size="inherit">
                      {current.sourcePath} · {current.key}
                    </Text>
                  </Row>
                  <Text size="small" tone="subtle" breakBehavior="anywhere">
                    <MessageText text={current.sourceText} />
                  </Text>
                  {previewInput?.findIn === "target" && current.replacedText !== undefined ? (
                    <Text
                      size="small"
                      dir="auto"
                      lang={contentLang(locale)}
                      breakBehavior="anywhere"
                    >
                      <RevisionDiffText
                        before={current.targetText}
                        after={current.replacedText}
                        locale={locale}
                      />
                    </Text>
                  ) : current.targetText ? (
                    <Text
                      size="small"
                      dir="auto"
                      lang={contentLang(locale)}
                      breakBehavior="anywhere"
                    >
                      <MessageText text={current.targetText} />
                    </Text>
                  ) : null}
                  {current.skip ? (
                    <Box>
                      <Badge variant="secondary">
                        {SKIP_ICONS[current.skip]}
                        <FormattedMessage {...SKIP_LABELS[current.skip]} />
                      </Badge>
                    </Box>
                  ) : null}
                </Box>
              ) : null}
            </Rows>
          ) : null}
        </Box>
      </FormDialog>
      <ConfirmDialog
        open={open && confirming}
        onOpenChange={setConfirming}
        title={
          <FormattedMessage
            {...messages.confirmReplaceAllTitle}
            values={{ count: replaceableIds.length }}
          />
        }
        description={<FormattedMessage {...messages.confirmReplaceAllDescription} />}
        confirmLabel={<FormattedMessage {...messages.confirm} />}
        cancelLabel={<FormattedMessage {...messages.cancel} />}
        pending={busy === "replace"}
        onConfirm={() => void replaceAll()}
      />
    </>
  );
}

/** How many strings are left alone for each reason, such as "Locked: 3". */
function SkippedReasons({ skipped }: { skipped: ContentEditorReplaceSkipped }) {
  return (
    <Row tagName="span" spacing="1.5u" wrap="wrap" width="auto" constrainChildren={false}>
      {SKIP_REASONS.filter((reason) => skipped[reason] > 0).map((reason) => (
        <Row key={reason} tagName="span" spacing="0.5u" alignY="center" width="auto">
          {SKIP_ICONS[reason]}
          <FormattedMessage
            {...messages.skipReasonCount}
            values={{
              reason: <FormattedMessage {...SKIP_LABELS[reason]} />,
              count: skipped[reason],
            }}
          />
        </Row>
      ))}
    </Row>
  );
}
