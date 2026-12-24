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
import { MessageText } from "@/components/content-editor/message-format/message-text";
import { RevisionDiffText } from "@/components/content-editor/activity-log/content-editor-revision-diff-text";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useEffect, useId, useState } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Language } from "@/components/ui/language";
import type {
  CatReplaceFindIn,
  CatReplaceMatch,
  CatReplacePreviewResponse,
  CatReplaceSkipReason,
} from "@/lib/go-svc/go-svc-cat-replace.types";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import {
  countContentEditorReplaceSkipped,
  defaultContentEditorFindReplaceInput,
  replaceableContentEditorMatchIds,
  type ContentEditorFindReplaceHandlers,
  type ContentEditorFindReplaceInput,
  type ContentEditorFindReplaceScope,
} from "./content-editor-find-replace";
import { contentEditorFindReplaceMessages as messages } from "./content-editor-find-replace.messages";

const SCOPE_LABELS: Record<ContentEditorFindReplaceScope, MessageDescriptor> = {
  file: messages.scopeFile,
  allFiles: messages.scopeAllFiles,
  filtered: messages.scopeFiltered,
};

const SKIP_LABELS: Record<CatReplaceSkipReason, MessageDescriptor> = {
  locked: messages.skipReasonLocked,
  hidden: messages.skipReasonHidden,
  approved: messages.skipReasonApproved,
  qa: messages.skipReasonQa,
  sourceReview: messages.skipReasonSourceReview,
};

const FIND_IN_OPTIONS: readonly CatReplaceFindIn[] = ["target", "source"];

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
  const fieldId = useId();
  const [input, setInput] = useState<ContentEditorFindReplaceInput>(() => ({
    ...defaultContentEditorFindReplaceInput,
    scope: handlers.scopes[0] ?? "filtered",
  }));
  const [preview, setPreview] = useState<CatReplacePreviewResponse | null>(null);
  // The input the preview was found with; a replace always uses it, not later edits.
  const [previewInput, setPreviewInput] = useState<ContentEditorFindReplaceInput | null>(null);
  const [index, setIndex] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setPreview(null);
      setPreviewInput(null);
      setConfirming(false);
      setError(null);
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
    setError(null);
    setIndex(0);
  };

  const errorMessage = (caught: unknown, fallback: MessageDescriptor) => {
    if (caught instanceof GoSvcClientError && caught.code === "invalid_find_pattern") {
      return intl.formatMessage(messages.invalidPattern);
    }
    return intl.formatMessage(fallback);
  };

  const runFind = async (findInput: ContentEditorFindReplaceInput) => {
    if (!findInput.find || busy) {
      return;
    }
    setBusy("find");
    setError(null);
    setConfirming(false);
    try {
      const result = await handlers.preview(findInput);
      setPreview(result);
      setPreviewInput(findInput);
      setIndex(0);
    } catch (caught) {
      setPreview(null);
      setPreviewInput(null);
      setError(errorMessage(caught, messages.findFailed));
    } finally {
      setBusy(null);
    }
  };

  const undo = handlers.undo;
  const announceReplace = (replacedCount: number, skipped: number, operationId?: string) => {
    const parts = [intl.formatMessage(messages.replaced, { count: replacedCount })];
    if (skipped > 0) {
      parts.push(intl.formatMessage(messages.replacedSkipped, { count: skipped }));
    }
    const action =
      operationId && undo
        ? {
            label: intl.formatMessage(messages.undo),
            onClick: () => {
              undo(operationId)
                .then(() => toast.success(intl.formatMessage(messages.undone)))
                .catch(() => toast.error(intl.formatMessage(messages.undoFailed)));
            },
          }
        : undefined;
    if (skipped > 0) {
      toast.warning(parts.join(" "), action ? { action } : undefined);
    } else {
      toast.success(parts.join(" "), action ? { action } : undefined);
    }
  };

  const replaceIds = async (ids: string[]) => {
    if (!previewInput || ids.length === 0 || busy) {
      return null;
    }
    setBusy("replace");
    setError(null);
    try {
      const result = await handlers.apply(previewInput, ids);
      announceReplace(
        result.replacedCount,
        countContentEditorReplaceSkipped(result.skipped),
        result.operationId,
      );
      return result;
    } catch (caught) {
      setError(errorMessage(caught, messages.replaceFailed));
      return null;
    } finally {
      setBusy(null);
    }
  };

  const matches = preview?.matches ?? [];
  const current: CatReplaceMatch | undefined = matches[index];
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage
              {...messages.description}
              values={{ locale: <Language locale={locale} show="code" /> }}
            />
          </DialogDescription>
        </DialogHeader>

        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void runFind({ ...input, scope });
          }}
        >
          <Box display="grid" spacing="1u">
            <Label htmlFor={`${fieldId}-find`}>
              <FormattedMessage {...messages.findLabel} />
            </Label>
            <Input
              id={`${fieldId}-find`}
              value={input.find}
              autoFocus
              maxLength={256}
              onChange={(event) => update({ find: event.target.value })}
            />
          </Box>
          <Box display="grid" spacing="1u">
            <Label htmlFor={`${fieldId}-replace`}>
              <FormattedMessage {...messages.replaceLabel} />
            </Label>
            <Input
              id={`${fieldId}-replace`}
              value={input.replace}
              maxLength={1024}
              disabled={input.findIn === "source"}
              onChange={(event) => update({ replace: event.target.value })}
            />
          </Box>

          <Row spacing="2u" alignY="end" wrap="wrap" constrainChildren={false} width="auto">
            <Box display="grid" spacing="1u">
              <Text tagName="span" size="small" weight="medium" id={`${fieldId}-in`}>
                <FormattedMessage {...messages.findInLabel} />
              </Text>
              <ToggleGroup<CatReplaceFindIn>
                size="sm"
                value={[input.findIn]}
                aria-labelledby={`${fieldId}-in`}
                onValueChange={(value) => {
                  const next = value[0];
                  if (next) {
                    update({ findIn: next });
                  }
                }}
              >
                {FIND_IN_OPTIONS.map((value) => (
                  <ToggleGroupItem key={value} value={value}>
                    <FormattedMessage
                      {...(value === "target" ? messages.findInTarget : messages.findInSource)}
                    />
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </Box>
            <div className="grid min-w-48 gap-1.5">
              <Label htmlFor={`${fieldId}-scope`}>
                <FormattedMessage {...messages.scopeLabel} />
              </Label>
              <Select
                value={scope}
                onValueChange={(value) => {
                  if (typeof value === "string" && scopes.includes(value as never)) {
                    update({ scope: value as ContentEditorFindReplaceScope });
                  }
                }}
              >
                <SelectTrigger id={`${fieldId}-scope`} width="full">
                  <SelectValue>{intl.formatMessage(SCOPE_LABELS[scope])}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {scopes.map((value) => (
                    <SelectItem key={value} value={value}>
                      <FormattedMessage {...SCOPE_LABELS[value]} />
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </Row>

          <Row spacing="2u" wrap="wrap" constrainChildren={false} width="auto">
            {(
              [
                ["matchCase", messages.matchCase],
                ["wholeWord", messages.wholeWord],
                ["regex", messages.regex],
              ] as const
            ).map(([option, label]) => (
              <Label key={option} weight="regular">
                <Checkbox
                  checked={input[option]}
                  onCheckedChange={(checked) => update({ [option]: checked === true })}
                />
                <FormattedMessage {...label} />
              </Label>
            ))}
          </Row>

          <Box>
            <Button
              type="submit"
              variant="outline"
              size="sm"
              pending={busy === "find"}
              pendingLabel={<FormattedMessage {...messages.finding} />}
              disabled={!input.find || busy !== null}
            >
              <MagnifyingGlassIcon data-icon="inline-start" />
              <FormattedMessage {...messages.find} />
            </Button>
          </Box>
        </form>

        {error ? (
          <Text role="alert" size="small" tone="critical">
            {error}
          </Text>
        ) : null}

        {preview ? (
          <Box display="grid" spacing="1u" aria-live="polite">
            {preview.stringCount === 0 ? (
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.noMatches} />
              </Text>
            ) : (
              <>
                <Text size="small">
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
                </Text>
                {preview.canReplace && countContentEditorReplaceSkipped(preview.skipped) > 0 ? (
                  <Text size="xsmall" tone="subtle">
                    <FormattedMessage
                      {...messages.skippedSummary}
                      values={{ count: countContentEditorReplaceSkipped(preview.skipped) }}
                    />
                  </Text>
                ) : null}
                {preview.truncated ? (
                  <Text size="xsmall" tone="subtle">
                    <FormattedMessage {...messages.truncated} />
                  </Text>
                ) : null}
              </>
            )}
            {replaceDisabledReason ? (
              <Text size="xsmall" tone="subtle">
                <FormattedMessage {...replaceDisabledReason} />
              </Text>
            ) : null}

            {current ? (
              <Box
                display="grid"
                spacing="1u"
                borderRadius="medium"
                border="standard"
                padding="1.5u"
                data-testid="find-replace-current"
              >
                <Row
                  spacing="1u"
                  alignX="spaceBetween"
                  alignY="center"
                  textSize="xsmall"
                  textTone="subtle"
                  width="auto"
                >
                  <Text tagName="span" minWidth="0" lineClamp={1} font="mono" size="inherit">
                    {current.sourcePath} · {current.key}
                  </Text>
                  <Box tagName="span" flexSize="fixed">
                    <FormattedMessage
                      {...messages.matchPosition}
                      values={{ current: index + 1, total: matches.length }}
                    />
                  </Box>
                </Row>
                <Text size="small" tone="subtle">
                  <MessageText text={current.sourceText} />
                </Text>
                {previewInput?.findIn === "target" && current.replacedText !== undefined ? (
                  <Text size="small" dir="auto" lang={locale} breakBehavior="anywhere">
                    <RevisionDiffText
                      before={current.targetText}
                      after={current.replacedText}
                      locale={locale}
                    />
                  </Text>
                ) : current.targetText ? (
                  <Text size="small">
                    <MessageText text={current.targetText} />
                  </Text>
                ) : null}
                {current.skip ? (
                  <Box>
                    <Badge variant="secondary">
                      <FormattedMessage {...SKIP_LABELS[current.skip]} />
                    </Badge>
                  </Box>
                ) : null}
              </Box>
            ) : null}
          </Box>
        ) : null}

        {confirming ? (
          <Text size="small" weight="medium" role="status">
            <FormattedMessage
              {...messages.confirmReplaceAll}
              values={{ count: replaceableIds.length }}
            />
          </Text>
        ) : null}

        <DialogFooter wrap>
          {confirming ? (
            <>
              <Button type="button" variant="outline" onClick={() => setConfirming(false)}>
                <FormattedMessage {...messages.cancel} />
              </Button>
              <Button
                type="button"
                pending={busy === "replace"}
                disabled={busy !== null}
                onClick={() => void replaceAll()}
              >
                <FormattedMessage {...messages.confirm} />
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                <FormattedMessage {...messages.close} />
              </Button>
              {preview && current ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy !== null || index >= matches.length - 1}
                    onClick={() => setIndex((value) => Math.min(value + 1, matches.length - 1))}
                  >
                    <FormattedMessage {...messages.skip} />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy !== null || !canReplaceCurrent}
                    onClick={() => void replaceCurrent()}
                  >
                    <FormattedMessage {...messages.replace} />
                  </Button>
                </>
              ) : null}
              {preview?.canReplace ? (
                <Button
                  type="button"
                  disabled={busy !== null || replaceableIds.length === 0}
                  onClick={() => setConfirming(true)}
                >
                  <FormattedMessage
                    {...messages.replaceAll}
                    values={{ count: replaceableIds.length }}
                  />
                </Button>
              ) : null}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
