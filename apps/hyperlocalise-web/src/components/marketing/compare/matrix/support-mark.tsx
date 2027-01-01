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
import { CheckIcon, CircleHalfIcon, MinusIcon, XIcon, type Icon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import type { MatrixSupport } from "./compare-matrix-data";
import { compareMatrixMessages } from "./compare-matrix.messages";
import styles from "./compare-matrix.module.css";

export const SUPPORT_ICONS: Record<MatrixSupport, Icon> = {
  yes: CheckIcon,
  partial: CircleHalfIcon,
  no: XIcon,
  unknown: MinusIcon,
};

/** Yes, partly, no or not found: an icon, a colour and a word. */
export function SupportMark({
  support,
  iconOnly = false,
}: {
  support: MatrixSupport;
  /** Keeps the word for screen readers only. */
  iconOnly?: boolean;
}) {
  const intl = useIntl();
  const MarkIcon = SUPPORT_ICONS[support];
  return (
    <span className={styles.mark} data-support={support}>
      <MarkIcon aria-hidden size={18} weight={support === "partial" ? "fill" : "bold"} />
      <span className={cn(iconOnly && "sr-only")}>
        {intl.formatMessage(compareMatrixMessages[support])}
      </span>
    </span>
  );
}
