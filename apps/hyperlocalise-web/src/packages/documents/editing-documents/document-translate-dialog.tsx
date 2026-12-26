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
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { useState } from "react";
import { CircleDashedIcon, FileTextIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { timesAiCost } from "@/components/ui/ai-cost";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { OptionRow, OptionSelect, OptionText } from "@/components/ui/option-row";

import { useSmallAiCost } from "@/packages/ai/pricing-small-actions/small-ai-costs";

import { type DocumentTranslateScope } from "./document-translation-plan";
import { documentEditorMessages as messages } from "./document-editor.messages";

const SCOPES = [
  {
    value: "untranslated",
    icon: <CircleDashedIcon />,
    message: messages.translateScopeUntranslated,
  },
  { value: "all", icon: <FileTextIcon />, message: messages.translateScopeAll },
] as const;

/**
 * Asks what to translate before AI translates a document. The result waits for review in the
 * `DocumentSuggestionBar`.
 */
export function DocumentTranslateDialog({
  open,
  onOpenChange,
  counts,
  onStart,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  counts: Record<DocumentTranslateScope, number>;
  onStart: (scope: DocumentTranslateScope, instructions: string) => void;
}) {
  const intl = useIntl();
  const [scope, setScope] = useState<DocumentTranslateScope>("untranslated");
  const [instructions, setInstructions] = useState("");
  const effectiveScope = counts.untranslated === 0 ? "all" : scope;
  const count = counts[effectiveScope];
  // Each block is asked for on its own.
  const cost = timesAiCost(useSmallAiCost("passage"), count);

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={intl.formatMessage(messages.translateDocument)}
      description={intl.formatMessage(messages.translateDialogDescription)}
      showDescription
      submitIcon={<UnicornIcon data-icon="inline-start" />}
      submitLabel={intl.formatMessage(messages.translateStart)}
      submitDisabled={count === 0}
      aiCost={cost ?? undefined}
      onSubmit={() => {
        onStart(effectiveScope, instructions.trim());
        onOpenChange(false);
      }}
    >
      <Box>
        <OptionRow label={intl.formatMessage(messages.translateScope)}>
          <OptionSelect
            label={intl.formatMessage(messages.translateScope)}
            value={effectiveScope}
            options={SCOPES.filter(({ value }) => value === "all" || counts[value] > 0).map(
              ({ value, icon, message }) => ({
                value,
                icon,
                label: intl.formatMessage(message, { count: counts[value] }),
              }),
            )}
            onValueChange={setScope}
          />
        </OptionRow>
        <OptionRow label={intl.formatMessage(messages.translateInstructions)}>
          <OptionText
            label={intl.formatMessage(messages.translateInstructions)}
            placeholder={intl.formatMessage(messages.translateInstructionsPlaceholder)}
            value={instructions}
            onValueChange={setInstructions}
          />
        </OptionRow>
      </Box>
    </FormDialog>
  );
}
