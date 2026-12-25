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
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { ScrollArea } from "@/components/ui/scroll-area";

import { glossaryConceptEditorMessages as messages } from "../glossary-concept-editor.messages";

/** Asks which language a new term is in. */
export function TermLanguageDialog({
  open,
  onOpenChange,
  locales,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locales: readonly string[];
  onPick: (locale: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.chooseTermLanguage} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.chooseTermLanguageDescription} />
          </DialogDescription>
        </DialogHeader>
        <ScrollArea maxHeight="large">
          <Box display="grid" spacing="1u" paddingEnd="0.5u">
            {locales.map((locale) => (
              <Button
                key={locale}
                type="button"
                variant="outline"
                align="between"
                onClick={() => onPick(locale)}
              >
                <Language locale={locale} />
              </Button>
            ))}
          </Box>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
