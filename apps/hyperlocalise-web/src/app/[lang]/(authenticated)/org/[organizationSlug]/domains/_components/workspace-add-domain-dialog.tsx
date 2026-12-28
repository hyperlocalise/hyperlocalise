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
import { useMemo, type ComponentProps } from "react";

import { DOMAIN_RESEARCH_MARKETS } from "@/lib/domains/research-prototype";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { AddDomainDialog } from "@/packages/domains/adding-domains/add-domain-dialog";
import type { AddDomainApi } from "@/packages/domains/adding-domains/linked-domain";

/** The dialog that links a domain or edits its locales, saving to one workspace. */
export function WorkspaceAddDomainDialog({
  organizationSlug,
  ...props
}: { organizationSlug: string } & Omit<ComponentProps<typeof AddDomainDialog>, "api" | "markets">) {
  const { client } = useGoSvcClient();
  const api = useMemo<AddDomainApi>(
    () => ({
      createLinkedDomain: (input) => client.domains.createLinkedDomain(organizationSlug, input),
      recommendMarkets: (id, input) =>
        client.domains.recommendLinkedDomainMarkets(organizationSlug, id, input),
      verifyLinkedDomain: (id, input) =>
        client.domains.verifyLinkedDomain(organizationSlug, id, input),
      updateMarkets: (id, input) =>
        client.domains.updateLinkedDomainMarkets(organizationSlug, id, input),
    }),
    [client, organizationSlug],
  );
  return <AddDomainDialog api={api} markets={DOMAIN_RESEARCH_MARKETS} {...props} />;
}
