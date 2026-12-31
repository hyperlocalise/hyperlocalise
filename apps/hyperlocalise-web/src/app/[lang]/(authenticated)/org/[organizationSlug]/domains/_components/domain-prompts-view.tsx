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
import { DomainPrompts } from "@/packages/domains/researching-domains/domain-prompts";

import { useDomainResearchCatalog } from "./domain-research-context";

export function DomainPromptsView({ linkedDomainId }: { linkedDomainId: string }) {
  const catalog = useDomainResearchCatalog(linkedDomainId);
  return catalog ? (
    <DomainPrompts
      prompt={catalog.prompt}
      brand={brandOf(catalog.domain.domainKey)}
      answers={catalog.promptResults}
    />
  ) : null;
}

/** The part of a domain that names the company: "acme" of "www.acme.com". */
function brandOf(domainKey: string) {
  return domainKey.replace(/^www\./, "").split(".")[0] ?? domainKey;
}
