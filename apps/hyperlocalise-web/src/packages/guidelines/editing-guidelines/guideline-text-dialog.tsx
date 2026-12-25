"use client";

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { useEffect, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { MarkdownEditor } from "@/packages/documents/editing-markdown/markdown-editor";
import type { MarkdownImages } from "@/packages/documents/editing-markdown/markdown-editor.types";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { GuidelineUploadSection } from "@/packages/guidelines/adding-guidelines/guideline-upload-section";

import { hasEditableText, type Guideline } from "./guideline";
import { guidelineTextDialogMessages as messages } from "./guideline-text-dialog.messages";
import { GUIDELINE_TEMPLATE_CONTENT, GUIDELINE_TEMPLATE_TITLE } from "./guideline-template";
import { FloppyDiskIcon } from "@phosphor-icons/react";

const TITLE_MAX_LENGTH = 200;
const CONTENT_MAX_LENGTH = 50_000;

function markdownFilename(title: string): string {
  const slug = title
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return `${(slug || "guideline").slice(0, 100)}.md`;
}

function markdownFile(title: string, content: string): File {
  const filename = markdownFilename(title);
  return new File([content], filename, { type: "text/markdown" });
}

/** What to save. `file` is null while only the title may have changed. */
export type GuidelineChange = { title: string; file: File | null };

/**
 * Creates a guideline from typed text, or edits the title and the text or file of one. Where it
 * applies is chosen on the page around this dialog.
 */
export function GuidelineTextDialog({
  open,
  onOpenChange,
  guideline = null,
  savedText = null,
  savedTextFailed = false,
  images,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The guideline to edit. Leave it out to create one. */
  guideline?: Guideline | null;
  /** Its text, for a guideline with `hasEditableText`. The editor waits for it. */
  savedText?: { guidelineId: string; content: string } | null;
  savedTextFailed?: boolean;
  /** Lets people add images to the text. */
  images?: MarkdownImages | null;
  /** The dialog closes once this is over. `file` is never null for a new guideline. */
  onSave: (change: GuidelineChange) => Promise<void>;
}) {
  const intl = useIntl();
  const editing = guideline != null;
  const [title, setTitle] = useState(guideline?.title ?? "");
  const [content, setContent] = useState("");
  const [editorEpoch, setEditorEpoch] = useState(0);
  const [replacementFile, setReplacementFile] = useState<File | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [contentError, setContentError] = useState<string | null>(null);
  const failure = useFailureNotice();
  const clearFailure = failure.clear;

  /** The guideline whose saved text is in `content`. The editor waits for it. */
  const [contentLoadedFor, setContentLoadedFor] = useState<string | null>(null);
  /** The saved text as the editor writes it, so that opening it does not count as an edit. */
  const unchangedContentRef = useRef("");

  // The text of a linked guideline is edited on its page.
  const linked = guideline?.source != null;
  const contentEditable =
    replacementFile == null && (guideline == null || hasEditableText(guideline));
  const selectedFile =
    replacementFile ?? (guideline ? { name: guideline.filename, size: guideline.byteSize } : null);

  useEffect(() => {
    setContentLoadedFor(null);
    if (open) {
      setTitle(guideline?.title ?? "");
      setContent("");
      setEditorEpoch(0);
      setReplacementFile(null);
      setTitleError(null);
      setContentError(null);
      clearFailure();
    }
  }, [open, guideline?.id, guideline?.title, editing, clearFailure]);

  useEffect(() => {
    if (open && savedText && contentLoadedFor !== savedText.guidelineId) {
      setContent(savedText.content);
      unchangedContentRef.current = savedText.content;
      setContentLoadedFor(savedText.guidelineId);
    }
  }, [open, savedText, contentLoadedFor]);

  const handleInitialContent = (initialContent: string) => {
    setContent(initialContent);
    unchangedContentRef.current = initialContent;
  };

  const save = useAction({
    onStart: failure.clear,
    run: onSave,
    onDone: () => onOpenChange(false),
    onFail: (_change, error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  const validate = (): boolean => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setTitleError(intl.formatMessage(messages.titleRequired));
    } else if (trimmedTitle.length > TITLE_MAX_LENGTH) {
      setTitleError(intl.formatMessage(messages.titleTooLong));
    } else {
      setTitleError(null);
    }
    if (replacementFile || !contentEditable) {
      setContentError(null);
    } else if (!content.trim()) {
      setContentError(intl.formatMessage(messages.contentRequired));
    } else if (content.length > CONTENT_MAX_LENGTH) {
      setContentError(intl.formatMessage(messages.contentTooLong));
    } else {
      setContentError(null);
    }
    const titleOk = !!trimmedTitle && trimmedTitle.length <= TITLE_MAX_LENGTH;
    const contentOk =
      replacementFile != null ||
      !contentEditable ||
      (!!content.trim() && content.length <= CONTENT_MAX_LENGTH);
    return titleOk && contentOk;
  };

  const handleSave = () => {
    if (!validate()) return;
    const contentChanged =
      contentEditable &&
      (guideline == null ||
        (contentLoadedFor === guideline.id && content !== unchangedContentRef.current));
    save.start({
      title: title.trim(),
      file: replacementFile ?? (contentChanged ? markdownFile(title.trim(), content) : null),
    });
  };

  const pending = save.isPending;
  const loadingContent =
    editing && contentEditable && !savedTextFailed && contentLoadedFor !== guideline.id;

  const applyTemplate = () => {
    setContent(GUIDELINE_TEMPLATE_CONTENT);
    setEditorEpoch((epoch) => epoch + 1);
    setContentError(null);
    if (!title.trim()) {
      setTitle(GUIDELINE_TEMPLATE_TITLE);
      setTitleError(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="4xl" scroll="body">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...(editing ? messages.editTitle : messages.createTitle)} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage
              {...(linked
                ? messages.editLinkedDescription
                : editing
                  ? messages.editDescription
                  : messages.createDescription)}
            />
          </DialogDescription>
        </DialogHeader>
        <ScrollArea overscroll="contain" height="fill">
          <Box display="grid" spacing="2u" paddingX="1u">
            <Field density="compact">
              <FieldLabel htmlFor="guideline-text-title">
                <FormattedMessage {...messages.titleLabel} />
              </FieldLabel>
              <Input
                id="guideline-text-title"
                value={title}
                maxLength={TITLE_MAX_LENGTH + 1}
                onChange={(event) => setTitle(event.target.value)}
                disabled={pending || loadingContent}
              />
              {titleError ? <FieldError>{titleError}</FieldError> : null}
            </Field>
            {linked ? (
              <Text size="small" tone="subtle" wrapStyle="pretty">
                <FormattedMessage {...messages.linkedHint} />
              </Text>
            ) : null}
            {editing && !linked && selectedFile ? (
              <GuidelineUploadSection
                showTitle={false}
                allowRemove={false}
                className="space-y-3"
                selectedFile={selectedFile}
                onFilesSelected={(files) => setReplacementFile(files[0] ?? null)}
              />
            ) : null}
            {contentEditable ? (
              <Field density="compact">
                <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
                  <FieldLabel htmlFor="guideline-text-content">
                    <FormattedMessage {...messages.contentLabel} />
                  </FieldLabel>
                  {!editing ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={applyTemplate}
                      disabled={pending}
                    >
                      <FormattedMessage {...messages.useTemplate} />
                    </Button>
                  ) : null}
                </Row>
                {loadingContent ? (
                  <Skeleton height={48} width="full" />
                ) : (
                  <MarkdownEditor
                    key={editorEpoch}
                    id="guideline-text-content"
                    value={content}
                    onChange={setContent}
                    onInitialContent={handleInitialContent}
                    disabled={pending}
                    placeholder={intl.formatMessage(messages.contentPlaceholder)}
                    ariaLabel={intl.formatMessage(messages.contentLabel)}
                    images={images}
                    className="min-h-48"
                  />
                )}
                {savedTextFailed ? (
                  <FieldError>
                    <FormattedMessage {...messages.loadFailed} />
                  </FieldError>
                ) : null}
                {contentError ? <FieldError>{contentError}</FieldError> : null}
              </Field>
            ) : null}
          </Box>
        </ScrollArea>
        {failure.notice}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={pending || loadingContent || (contentEditable && savedTextFailed)}
          >
            <FloppyDiskIcon data-icon="inline-start" />
            <FormattedMessage {...messages.save} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
