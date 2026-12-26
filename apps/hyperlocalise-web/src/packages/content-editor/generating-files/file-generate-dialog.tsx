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
import { ImageIcon, TextTIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import type { AiCost } from "@/components/ui/ai-cost";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { OptionRow, OptionText } from "@/components/ui/option-row";
import { Text } from "@/components/ui/typography";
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
  aiCost,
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
  /** What it costs, and the AI credit left. */
  aiCost?: AiCost | null;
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

  const submit = async () => {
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
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!isSubmitting) onOpenChange(next);
      }}
      size="lg"
      title={
        <FormattedMessage
          {...(imageContext
            ? mode === "generate"
              ? generateImageMessages.localise
              : generateImageMessages.regenerate
            : titleMessage)}
        />
      }
      description={
        imageContext ? (
          <FormattedMessage
            {...generateImageMessages.generateDescription}
            values={{ locale: <Language locale={imageContext.targetLocale} show="code" /> }}
          />
        ) : (
          <FormattedMessage {...fileGenerateDialogMessages.generateDialogDescription} />
        )
      }
      showDescription
      failure={failure.notice}
      aiCost={aiCost}
      submitIcon={<UnicornIcon data-icon="inline-start" />}
      submitLabel={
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
      }
      pending={isSubmitting}
      onSubmit={() => void submit()}
    >
      <Box>
        {imageContext ? (
          <OptionRow label={<FormattedMessage {...generateImageMessages.textInImage} />}>
            <Row spacing="1u" alignY="start" width="auto">
              <Box paddingStart="1u" paddingTop="0.5u">
                {imageContext.layerCount ? <TextTIcon aria-hidden /> : <ImageIcon aria-hidden />}
              </Box>
              <Text tagName="span" size="small">
                <FormattedMessage
                  {...(imageContext.layerCount
                    ? generateImageMessages.layerContext
                    : generateImageMessages.noLayerContext)}
                  values={{ count: imageContext.layerCount }}
                />
              </Text>
            </Row>
          </OptionRow>
        ) : null}
        <OptionRow label={<FormattedMessage {...fileGenerateDialogMessages.instructions} />}>
          <OptionText
            label={intl.formatMessage(fileGenerateDialogMessages.instructions)}
            value={instructions}
            onValueChange={setInstructions}
            placeholder={intl.formatMessage(
              imageContext
                ? generateImageMessages.additionalPlaceholder
                : contentEditorFileGeneratePromptPlaceholderMessage(viewerId),
            )}
            disabled={isSubmitting}
          />
        </OptionRow>
      </Box>
    </FormDialog>
  );
}
