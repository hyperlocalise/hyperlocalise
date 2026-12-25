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
import { generateImageMessages } from "./file-generate-dialog.messages";
import { useEffect, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Textarea } from "@/components/ui/textarea";
import { Language } from "@/components/ui/language";

import type { ContentEditorFileViewerId } from "@/packages/content-editor/showing-files/file-viewer-id";

import {
  contentEditorFileGeneratePromptPlaceholderMessage,
  fileGenerateDialogMessages,
} from "./file-generate-dialog.messages";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

export function ContentEditorFileGenerateDialog({
  open,
  onOpenChange,
  mode,
  viewerId,
  isSubmitting = false,
  onSubmit,
  imageContext,
  describeRefusal,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "generate" | "regenerate";
  viewerId: ContentEditorFileViewerId | null;
  isSubmitting?: boolean;
  imageContext?: { targetLocale: string; layerCount: number; hasUnsavedLayers: boolean };
  onSubmit: (instructions: string) => void | Promise<void>;
  /** Why the app refused the work, such as a used up AI credit. */
  describeRefusal?: (cause: unknown) => string | null;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const { clear: clearFailure } = failure;
  const [instructions, setInstructions] = useState("");

  useEffect(() => {
    if (!open) {
      setInstructions("");
      clearFailure();
    }
  }, [clearFailure, open]);

  const titleMessage =
    mode === "generate"
      ? fileGenerateDialogMessages.generateDialogTitle
      : fileGenerateDialogMessages.regenerateDialogTitle;
  const submitMessage =
    mode === "generate"
      ? fileGenerateDialogMessages.generate
      : fileGenerateDialogMessages.regenerate;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isSubmitting) onOpenChange(next);
      }}
    >
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage
              {...(imageContext
                ? mode === "generate"
                  ? generateImageMessages.localise
                  : generateImageMessages.regenerate
                : titleMessage)}
            />
          </DialogTitle>
          <DialogDescription>
            {imageContext ? (
              <FormattedMessage
                {...generateImageMessages.generateDescription}
                values={{ locale: <Language locale={imageContext.targetLocale} show="code" /> }}
              />
            ) : (
              <FormattedMessage {...fileGenerateDialogMessages.generateDialogDescription} />
            )}
          </DialogDescription>
        </DialogHeader>
        {imageContext ? (
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...(imageContext.layerCount
                ? generateImageMessages.layerContext
                : generateImageMessages.noLayerContext)}
              values={{ count: imageContext.layerCount }}
            />
          </Text>
        ) : null}
        <Rows spacing="1u">
          <label
            htmlFor="content-editor-file-generate-instructions"
            className="text-sm font-medium text-foreground"
          >
            <FormattedMessage
              {...(imageContext
                ? generateImageMessages.additionalInstructions
                : fileGenerateDialogMessages.generatePromptLabel)}
            />
          </label>
          <Textarea
            id="content-editor-file-generate-instructions"
            value={instructions}
            onChange={(event) => setInstructions(event.currentTarget.value)}
            placeholder={intl.formatMessage(
              imageContext
                ? generateImageMessages.additionalPlaceholder
                : contentEditorFileGeneratePromptPlaceholderMessage(viewerId),
            )}
            rows={5}
            disabled={isSubmitting}
            resize="vertical"
          />
        </Rows>
        {failure.notice}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
          >
            <FormattedMessage {...fileGenerateDialogMessages.generateDialogCancel} />
          </Button>
          <Button
            type="button"
            pending={isSubmitting}
            pendingLabel={
              imageContext ? <FormattedMessage {...generateImageMessages.localising} /> : undefined
            }
            onClick={async () => {
              failure.clear();
              try {
                await onSubmit(instructions.trim());
              } catch (error) {
                failure.show(
                  intl.formatMessage(
                    imageContext
                      ? generateImageMessages.generationError
                      : fileGenerateDialogMessages.generateFailed,
                  ),
                  describeRefusal?.(error) ?? error,
                );
              }
            }}
          >
            <UnicornIcon data-icon="inline-start" />
            <FormattedMessage
              {...(imageContext
                ? imageContext.hasUnsavedLayers
                  ? mode === "generate"
                    ? generateImageMessages.saveLocalise
                    : generateImageMessages.saveRegenerate
                  : mode === "generate"
                    ? generateImageMessages.localise
                    : generateImageMessages.regenerate
                : submitMessage)}
            />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
