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
import { WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import { howTranslatedMessages as messages } from "./how-translated.messages";

/** AI wrote a string's translation. A person may have changed it, or should check it. */
export type AiMarkState = "plain" | "edited" | "check";

const LABELS = {
  plain: messages.openPanel,
  edited: messages.openPanelEdited,
  check: messages.openPanelCheck,
} as const satisfies Record<AiMarkState, unknown>;

/**
 * Says that AI wrote a row's translation, under the row's match percentage. It takes no height of
 * its own, so a row is as high with it as without. The parent is `relative`. Opens the panel with
 * the details.
 */
export function AiMark({
  state,
  place = "bottom",
  inTabOrder,
  onOpen,
}: {
  state: AiMarkState;
  /**
   * `bottom` is level with the key in a compact row. `second-line` keeps it near the percentage in
   * a tall row.
   */
  place?: "bottom" | "second-line";
  /** False on rows that are not open, so that Tab goes from translation to translation. */
  inTabOrder: boolean;
  onOpen?: () => void;
}) {
  const intl = useIntl();
  return (
    <button
      type="button"
      data-slot="ai-mark"
      data-state={state}
      tabIndex={inTabOrder ? undefined : -1}
      aria-label={intl.formatMessage(LABELS[state])}
      onClick={onOpen}
      className={cn(
        "absolute inset-x-0 flex h-4.5 items-center justify-center gap-0.5 rounded-sm text-xs text-foreground outline-none hover:bg-accent-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        place === "bottom" ? "bottom-0" : "top-6",
      )}
    >
      <UnicornIcon aria-hidden className="size-3.5 shrink-0" />
      <FormattedMessage {...messages.mark} />
      {state === "check" ? (
        <WarningIcon aria-hidden weight="fill" className="size-3.5 shrink-0 text-warning" />
      ) : null}
    </button>
  );
}
