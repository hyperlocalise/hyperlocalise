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
import { useState, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CopyField } from "@/components/ui/copy-button";
import { copyOnceDialogMessages as messages } from "@/components/ui/copy-once-dialog.messages";
import { FormDialog } from "@/components/ui/form-dialog";

/**
 * Shows a new key or secret for the only time. Closing it before people have copied it asks first.
 * Render it only while there is a value, and drop the value in `onClose`.
 */
export function CopyOnceDialog({
  title,
  description,
  label,
  value,
  copyLabel,
  children,
  dismissDescription = <FormattedMessage {...messages.dismissDescription} />,
  onClose,
}: {
  /** What was made, such as "API key created". */
  title: ReactNode;
  /** What it is for. */
  description: ReactNode;
  /** What the value is and whose, such as "Production CI". */
  label: string;
  value: string;
  /** Names what is copied: "Copy key". */
  copyLabel: ReactNode;
  /** What else to know, such as how long the old secret still works. */
  children?: ReactNode;
  /** What to do when the value is lost. */
  dismissDescription?: ReactNode;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);

  return (
    <>
      <FormDialog
        open
        onOpenChange={(open) => {
          if (open) return;
          if (copied) onClose();
          else setAsking(true);
        }}
        title={title}
        description={description}
        showDescription
        warning={<FormattedMessage {...messages.copyNow} />}
        closeOnly={<FormattedMessage {...messages.done} />}
      >
        {/* People can also select the value and copy it themselves. */}
        <div onCopy={() => setCopied(true)}>
          <CopyField
            label={label}
            value={value}
            copyLabel={copyLabel}
            onCopied={() => setCopied(true)}
          />
        </div>
        {children}
      </FormDialog>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={<FormattedMessage {...messages.dismissTitle} />}
        description={dismissDescription}
        cancelLabel={<FormattedMessage {...messages.stay} />}
        confirmLabel={<FormattedMessage {...messages.dismiss} />}
        destructive
        onConfirm={onClose}
      />
    </>
  );
}
