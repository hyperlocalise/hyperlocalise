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
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { TypographyP } from "@/components/ui/typography";

import { glossaryDetailPageContentMessages as messages } from "./glossary-detail-page-content.messages";

/** A glossary, or its terms, that failed to load: what went wrong and a way to try again. */
export function GlossaryLoadError({
  title,
  error,
  onRetry,
  isRetrying,
  className,
}: {
  title: MessageDescriptor;
  error: Error | null;
  onRetry: () => void;
  isRetrying: boolean;
  className?: string;
}) {
  return (
    <div role="alert" className={className}>
      <TypographyP size="small" weight="medium" tone="critical">
        <FormattedMessage {...title} />
      </TypographyP>
      {error?.message ? (
        <TypographyP className="mt-1" size="xsmall" tone="subtle">
          {error.message}
        </TypographyP>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-3"
        disabled={isRetrying}
        onClick={onRetry}
      >
        <FormattedMessage {...messages.retryLoad} />
      </Button>
    </div>
  );
}
