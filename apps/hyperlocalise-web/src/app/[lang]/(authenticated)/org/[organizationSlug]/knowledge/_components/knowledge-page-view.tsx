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
import Link from "next/link";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { PlusIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";

import { PageHeader } from "../../_components/workspace-resource-shared";
import { knowledgePageViewMessages } from "./knowledge-page-view.messages";

export function KnowledgePageHeader({
  addSourcesHref,
  children,
}: {
  addSourcesHref?: string;
  children?: ReactNode;
}) {
  const intl = useIntl();
  return (
    <PageHeader
      title={intl.formatMessage(knowledgePageViewMessages.title)}
      actions={
        addSourcesHref ? (
          <Button
            nativeButton={false}
            size="sm"
            className="w-full sm:w-fit"
            render={<Link href={addSourcesHref} />}
          >
            <PlusIcon data-icon="inline-start" />
            <FormattedMessage {...knowledgePageViewMessages.addSources} />
          </Button>
        ) : null
      }
    >
      {children}
    </PageHeader>
  );
}
