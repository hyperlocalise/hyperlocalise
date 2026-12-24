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
import { Text } from "@/components/ui/typography";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { useState } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

import { type DocumentTranslateScope } from "./document-translation-plan";
import { documentEditorMessages as messages } from "./document-editor.messages";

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{intl.formatMessage(messages.translateDocument)}</DialogTitle>
          <DialogDescription>
            {intl.formatMessage(messages.translateDialogDescription)}
          </DialogDescription>
        </DialogHeader>
        <RadioGroup
          aria-label={intl.formatMessage(messages.translateDocument)}
          variant="card"
          value={effectiveScope}
          onValueChange={setScope}
        >
          {(["untranslated", "all"] as const).map((option) => (
            <RadioGroupItem
              key={option}
              value={option}
              disabled={option === "untranslated" && counts.untranslated === 0}
            >
              {intl.formatMessage(
                option === "untranslated"
                  ? messages.translateScopeUntranslated
                  : messages.translateScopeAll,
                { count: counts[option] },
              )}
            </RadioGroupItem>
          ))}
        </RadioGroup>
        <label className="flex flex-col gap-1.5 text-sm">
          <Text tagName="span" tone="subtle" size="inherit">
            {intl.formatMessage(messages.translateInstructions)}
          </Text>
          <Textarea
            value={instructions}
            onChange={(event) => setInstructions(event.currentTarget.value)}
            minHeight="medium"
          />
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {intl.formatMessage(messages.cancel)}
          </Button>
          <Button
            disabled={count === 0}
            onClick={() => {
              onStart(effectiveScope, instructions.trim());
              onOpenChange(false);
            }}
          >
            <UnicornIcon data-icon="inline-start" />
            {intl.formatMessage(messages.translateStart)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
