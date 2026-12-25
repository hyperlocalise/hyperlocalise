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
import { DomainBrand } from "@/packages/domains/researching-domains/domain-brand";

import { useDomainResearchCatalog } from "./domain-research-context";

export function DomainBrandView({ linkedDomainId }: { linkedDomainId: string }) {
  const catalog = useDomainResearchCatalog(linkedDomainId);
  // go-svc doesn't ask AI assistants yet and sends zeros, which are not a result.
  const isMeasured = Object.values(catalog?.engineMentions ?? {}).some((share) => share > 0);
  return catalog ? (
    <DomainBrand
      engineMentions={isMeasured ? catalog.engineMentions : null}
      competitors={catalog.competitors}
    />
  ) : null;
}
