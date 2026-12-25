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
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { Title } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

import { formatChecksSectionMessages } from "./format-checks-section.messages";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorFormatChecks } from "./format-checks";

function FormatChecksSkeleton() {
  return (
    <Rows spacing="1.5u">
      {[0, 1, 2].map((item) => (
        <Row key={item} spacing="1u" alignY="start">
          <Skeleton shape="round" size={4} fixed />
          <Rows spacing="0.5u">
            <Skeleton shape="round" height={4} width={36} />
            <Skeleton shape="round" height={4} width="10/12" />
          </Rows>
        </Row>
      ))}
    </Rows>
  );
}

export function ContentEditorEditorFormatChecksSection({
  formatChecks,
  scope,
  empty,
  isLoading,
  showHeading = true,
  explainingCheckId = null,
  onExplain,
}: {
  formatChecks: ContentEditorFormatCheck[];
  /** Names the translation these checks are about. */
  scope?: string;
  /** What to show without checks. */
  empty?: ReactNode;
  isLoading: boolean;
  showHeading?: boolean;
  explainingCheckId?: string | null;
  onExplain?: (check: ContentEditorFormatCheck) => void;
}) {
  const showLoadingSpinner = isLoading && formatChecks.length > 0;

  return (
    <section
      className={showHeading ? "space-y-3" : undefined}
      aria-busy={isLoading}
      data-testid="editor-format-checks"
    >
      {showHeading ? (
        <Row spacing="1u" alignY="center" width="auto">
          <Title tagName="h3" typographyRole="label-title" tone="subtle">
            <FormattedMessage {...formatChecksSectionMessages.formatQaChecks} />
          </Title>
          {showLoadingSpinner ? <Spinner size="xs" tone="subtle" /> : null}
        </Row>
      ) : null}
      <div className={showLoadingSpinner ? "opacity-80 transition-opacity" : undefined}>
        <ContentEditorFormatChecks
          checks={formatChecks}
          scope={scope}
          empty={isLoading ? <FormatChecksSkeleton /> : empty}
          explainingCheckId={explainingCheckId}
          onExplain={onExplain}
        />
      </div>
    </section>
  );
}
