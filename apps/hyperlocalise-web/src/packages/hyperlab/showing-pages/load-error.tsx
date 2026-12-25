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
import { FormattedMessage } from "react-intl";

import { LoadError, type LoadErrorProps } from "@/components/ui/load-error";

import { loadErrorMessages as messages } from "./load-error.messages";

export function HyperlabLoadError({
  error,
  onRetry,
  size,
}: {
  error: unknown;
  onRetry?: () => void;
  /** `compact` in dialogs and above content that did load. */
  size?: LoadErrorProps["size"];
}) {
  return (
    <LoadError
      title={<FormattedMessage {...messages.loadError} />}
      description={error instanceof Error ? error.message : undefined}
      onRetry={onRetry}
      size={size}
    />
  );
}
