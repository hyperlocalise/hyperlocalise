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
import { imageViewerMessages } from "./content-editor-image-viewer.messages";
import { useEffect, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { aiCreditExhaustedMessages } from "@/components/billing/ai-credit-exhausted.messages";
import { isAiCreditExhaustedError } from "@/lib/billing/ai-credit-refusal";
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

import type { ContentEditorFileViewerId } from "@/components/content-editor/workspace/content-editor-file-view-capabilities";

import {
  contentEditorFileGeneratePromptPlaceholderMessage,
  contentEditorFileViewMessages,
} from "./content-editor-file-view.messages";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

export function ContentEditorFileGenerateDialog({
  open,
  onOpenChange,
  mode,
  viewerId,
  isSubmitting = false,
  onSubmit,
  imageContext,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "generate" | "regenerate";
  viewerId: ContentEditorFileViewerId | null;
  isSubmitting?: boolean;
  imageContext?: { targetLocale: string; layerCount: number; hasUnsavedLayers: boolean };
  onSubmit: (instructions: string) => void | Promise<void>;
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
      ? contentEditorFileViewMessages.generateDialogTitle
      : contentEditorFileViewMessages.regenerateDialogTitle;
  const submitMessage =
    mode === "generate"
      ? contentEditorFileViewMessages.generate
      : contentEditorFileViewMessages.regenerate;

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
                  ? imageViewerMessages.localise
                  : imageViewerMessages.regenerate
                : titleMessage)}
            />
          </DialogTitle>
          <DialogDescription>
            {imageContext ? (
              <FormattedMessage
                {...imageViewerMessages.generateDescription}
                values={{ locale: <Language locale={imageContext.targetLocale} show="code" /> }}
              />
            ) : (
              <FormattedMessage {...contentEditorFileViewMessages.generateDialogDescription} />
            )}
          </DialogDescription>
        </DialogHeader>
        {imageContext ? (
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...(imageContext.layerCount
                ? imageViewerMessages.layerContext
                : imageViewerMessages.noLayerContext)}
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
                ? imageViewerMessages.additionalInstructions
                : contentEditorFileViewMessages.generatePromptLabel)}
            />
          </label>
          <Textarea
            id="content-editor-file-generate-instructions"
            value={instructions}
            onChange={(event) => setInstructions(event.currentTarget.value)}
            placeholder={intl.formatMessage(
              imageContext
                ? imageViewerMessages.additionalPlaceholder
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
            <FormattedMessage {...contentEditorFileViewMessages.generateDialogCancel} />
          </Button>
          <Button
            type="button"
            pending={isSubmitting}
            pendingLabel={
              imageContext ? <FormattedMessage {...imageViewerMessages.localising} /> : undefined
            }
            onClick={async () => {
              failure.clear();
              try {
                await onSubmit(instructions.trim());
              } catch (error) {
                failure.show(
                  intl.formatMessage(
                    imageContext
                      ? imageViewerMessages.generationError
                      : contentEditorFileViewMessages.generateFailed,
                  ),
                  isAiCreditExhaustedError(error)
                    ? intl.formatMessage(aiCreditExhaustedMessages.exhausted)
                    : error,
                );
              }
            }}
          >
            <UnicornIcon data-icon="inline-start" />
            <FormattedMessage
              {...(imageContext
                ? imageContext.hasUnsavedLayers
                  ? mode === "generate"
                    ? imageViewerMessages.saveLocalise
                    : imageViewerMessages.saveRegenerate
                  : mode === "generate"
                    ? imageViewerMessages.localise
                    : imageViewerMessages.regenerate
                : submitMessage)}
            />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
