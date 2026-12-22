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

import { TypographyH1, TypographyP } from "@/components/ui/typography";

import { GlossaryActivityFeed } from "./glossary-activity-feed";
import { glossaryHistoryPageMessages as messages } from "./glossary-history-page.messages";

/**
 * The activity feed on a page of its own. Glossary pages show it as their Activity tab; this
 * address also works for managers after the glossary is deleted.
 */
export function GlossaryHistoryPage({
  organizationSlug,
  glossaryId,
}: {
  organizationSlug: string;
  glossaryId: string;
}) {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <section className="grid gap-2">
        <TypographyH1>
          <FormattedMessage {...messages.title} />
        </TypographyH1>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.description} />
        </TypographyP>
      </section>
      <GlossaryActivityFeed organizationSlug={organizationSlug} glossaryId={glossaryId} />
    </main>
  );
}
