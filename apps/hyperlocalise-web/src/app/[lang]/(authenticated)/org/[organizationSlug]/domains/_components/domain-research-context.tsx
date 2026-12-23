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

import { createContext, useContext } from "react";
import type { DomainResearchCatalog, DomainResearchDomain } from "@/lib/domains/research-prototype";

export type DomainResearchContextValue = {
  domain: DomainResearchDomain;
  localeId: string | null;
  /** The locale's research; null on pages that work without it. */
  catalog: DomainResearchCatalog | null;
};

export const DomainResearchContext = createContext<DomainResearchContextValue | null>(null);

export function useDomainResearch() {
  return useContext(DomainResearchContext);
}

export function useDomainResearchCatalog(_linkedDomainId?: string) {
  return useDomainResearch()?.catalog ?? null;
}
