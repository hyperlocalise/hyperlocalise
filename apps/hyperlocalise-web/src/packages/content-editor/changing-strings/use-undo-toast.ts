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
import { useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { undoToastMessages as messages } from "@/packages/content-editor/changing-strings/use-undo-toast.messages";

/**
 * Says what was removed and offers it back. Removing takes one click, so a wrong click must be as
 * easy to take back. The string can have changed by then: pass a `restore` that names its own.
 */
export function useUndoToast() {
  const intl = useIntl();
  return (removed: MessageDescriptor, restore: () => void | Promise<void>) => {
    toast(intl.formatMessage(removed), {
      action: {
        label: intl.formatMessage(messages.undo),
        onClick: () => {
          void (async () => {
            try {
              await restore();
            } catch {
              toast.error(intl.formatMessage(messages.undoFailed));
            }
          })();
        },
      },
    });
  };
}
