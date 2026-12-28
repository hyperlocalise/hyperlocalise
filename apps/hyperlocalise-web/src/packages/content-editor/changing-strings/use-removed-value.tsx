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
import { useEffect, useState, type ReactNode } from "react";
import { announce } from "@ui-sdk/core";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { DoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FieldError } from "@/components/ui/field";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";

import { removedValueMessages as messages } from "./removed-value.messages";

type Restore = () => void | Promise<void>;

/**
 * Says "Removed" where a value of a string was, with an Undo button, because these are removed in
 * one click. Call `show` once the value is gone and render `notice` in place of the empty value. It
 * stays until there is a value again or another string is open: name the string with `scope`.
 */
export function useRemovedValue({ scope, hasValue }: { scope: string; hasValue: boolean }) {
  const intl = useIntl();
  const [last, setRemoved] = useState<{
    scope: string;
    restore: Restore;
    pending?: boolean;
    failed?: boolean;
  } | null>(null);
  const removed = last?.scope === scope ? last : null;

  // Only when a value arrives: `show` can run before the old one has left the page.
  useEffect(() => {
    if (hasValue) setRemoved(null);
  }, [hasValue]);

  async function undo(restore: Restore) {
    const own = { scope, restore };
    setRemoved({ ...own, pending: true });
    const settle = (next: typeof last) =>
      // Another string may be open by now, with its own removed value.
      setRemoved((current) => (current?.restore === restore ? next : current));
    try {
      await restore();
      settle(null);
      announce(intl.formatMessage(doneMarkMessages.restored));
    } catch {
      settle({ ...own, failed: true });
    }
  }

  const notice: ReactNode = removed ? (
    <Rows spacing="0.5u">
      <Row spacing="1u" alignY="center" width="auto">
        <DoneMark>
          <FormattedMessage {...doneMarkMessages.removed} />
        </DoneMark>
        <Button
          type="button"
          variant="outline"
          size="xs"
          pending={removed.pending}
          onClick={() => void undo(removed.restore)}
        >
          <FormattedMessage {...doneMarkMessages.undo} />
        </Button>
      </Row>
      {removed.failed ? (
        <FieldError size="xsmall">{intl.formatMessage(messages.undoFailed)}</FieldError>
      ) : null}
    </Rows>
  ) : null;

  return {
    notice,
    show(restore: Restore) {
      setRemoved({ scope, restore });
      announce(intl.formatMessage(doneMarkMessages.removed));
    },
  };
}

export type RemovedValueState = ReturnType<typeof useRemovedValue>;
