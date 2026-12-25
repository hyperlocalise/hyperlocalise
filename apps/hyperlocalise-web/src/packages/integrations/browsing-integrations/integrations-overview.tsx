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
"use client";

import { useState, type ReactNode } from "react";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import { WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ItemStack } from "@/components/ui/item";
import { Rows } from "@/components/ui/layout/rows";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { IntegrationCategoryLabel } from "./integration-row";
import { integrationsOverviewMessages as messages } from "./integrations-overview.messages";

export type IntegrationCategory = {
  id: string;
  name: ReactNode;
  /** The rows of its products. */
  rows: ReactNode;
};

/** The Integrations page: every category under its name, or only the one people choose. */
export function IntegrationsOverview({
  categories,
  failure,
}: {
  categories: readonly IntegrationCategory[];
  /** Why connecting a product did not work, for people who come back from it. */
  failure?: { title: string; description: string } | null;
}) {
  const intl = useIntl();
  const [shown, setShown] = useState("all");
  const [listRef] = useAutoAnimate<HTMLDivElement>();

  return (
    <PageShell minWidth="0" data-testid="page-workspace-integrations">
      <PageHeader title={intl.formatMessage(messages.pageTitle)} />

      {failure ? (
        <Alert variant="destructive">
          <WarningIcon />
          <AlertTitle>{failure.title}</AlertTitle>
          <AlertDescription>{failure.description}</AlertDescription>
        </Alert>
      ) : null}

      <Tabs value={shown} onValueChange={(value) => setShown(String(value))}>
        <div className="min-w-0 max-w-full overflow-x-auto">
          <TabsList>
            <TabsTrigger value="all">
              <FormattedMessage {...messages.categoryFilterAll} />
            </TabsTrigger>
            {categories.map(({ id, name }) => (
              <TabsTrigger key={id} value={id}>
                {name}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <Rows ref={listRef} spacing="3u">
          {categories
            .filter(({ id }) => shown === "all" || shown === id)
            .map(({ id, name, rows }) => (
              <Rows key={id} spacing="1.5u">
                <IntegrationCategoryLabel>{name}</IntegrationCategoryLabel>
                <ItemStack>{rows}</ItemStack>
              </Rows>
            ))}
        </Rows>
      </Tabs>
    </PageShell>
  );
}
