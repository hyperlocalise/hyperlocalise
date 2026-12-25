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
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";

import { translationActionsMessages } from "@/packages/content-editor/writing-translations/translation-actions.messages";
import { Row } from "@/components/ui/layout/row";

import { ContentEditorEditorShortcutKbd } from "@/packages/content-editor/using-shortcuts/shortcut-kbd";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";

export function ContentEditorEditorActions({
  primaryActionLabel,
  isMac,
  canTriggerApprove,
  canTriggerSaveDraft = canTriggerApprove,
  isApproving,
  isSavingDraft,
  onApprove,
  onSaveDraft,
  showApprove = true,
}: {
  primaryActionLabel: string;
  isMac: boolean;
  canTriggerApprove: boolean;
  /** Defaults to `canTriggerApprove`. */
  canTriggerSaveDraft?: boolean;
  isApproving: boolean;
  isSavingDraft: boolean;
  onApprove: () => void;
  onSaveDraft?: () => void;
  showApprove?: boolean;
}) {
  if (!showApprove && !onSaveDraft) {
    return null;
  }

  return (
    <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
      {showApprove ? (
        <Button
          variant="default"
          width="grow-on-mobile"
          onClick={onApprove}
          pending={isApproving}
          disabled={!canTriggerApprove}
        >
          {primaryActionLabel}
          <ContentEditorEditorShortcutKbd shortcut="approve" isMac={isMac} tone="onPrimary" />
          {/* The inline key cap already shows the shortcut from lg up. */}
          <ContentEditorShortcutHint shortcut="approve" hideAbove="large" />
        </Button>
      ) : null}
      {onSaveDraft ? (
        <Button
          variant="outline"
          width="grow-on-mobile"
          onClick={onSaveDraft}
          pending={isSavingDraft}
          disabled={!canTriggerSaveDraft}
        >
          <FloppyDiskIcon className="size-4" data-icon="inline-start" />
          <FormattedMessage {...translationActionsMessages.saveAsDraft} />
          <ContentEditorShortcutHint shortcut="saveDraft" />
        </Button>
      ) : null}
    </Row>
  );
}
