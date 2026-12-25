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

import { Rows } from "@/components/ui/layout/rows";
import { Title } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorFormatChecks } from "./content-editor-format-checks";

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
  isLoading,
  showHeading = true,
  explainingCheckId = null,
  onExplain,
}: {
  formatChecks: ContentEditorFormatCheck[];
  isLoading: boolean;
  showHeading?: boolean;
  explainingCheckId?: string | null;
  onExplain?: (check: ContentEditorFormatCheck) => void;
}) {
  const showInitialSkeleton = isLoading && formatChecks.length === 0;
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
            <FormattedMessage {...contentEditorEditorPanelMessages.formatQaChecks} />
          </Title>
          {showLoadingSpinner ? <Spinner size="xs" tone="subtle" /> : null}
        </Row>
      ) : null}
      {showInitialSkeleton ? (
        <FormatChecksSkeleton />
      ) : (
        <div className={showLoadingSpinner ? "opacity-80 transition-opacity" : undefined}>
          <ContentEditorFormatChecks
            checks={formatChecks}
            explainingCheckId={explainingCheckId}
            onExplain={onExplain}
          />
        </div>
      )}
    </section>
  );
}
