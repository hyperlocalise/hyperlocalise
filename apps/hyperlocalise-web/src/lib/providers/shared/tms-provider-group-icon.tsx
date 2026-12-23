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
import { PlugIcon } from "@phosphor-icons/react";

import { BrandLogomark } from "@/components/brand/brand-logomark";
import { TmsProviderBrandMark } from "@/lib/providers/shared/tms-provider-brand-mark";
import { hasTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";

/** The logo of where a group of records comes from: "native" for Hyperlocalise, or a TMS. */
export function TmsProviderGroupIcon({ providerKind }: { providerKind: string }) {
  if (providerKind === "native") {
    return <BrandLogomark alt="" width={24} height={24} className="size-6 max-w-none shrink-0" />;
  }
  if (hasTmsProviderBranding(providerKind)) {
    return (
      <TmsProviderBrandMark
        providerKind={providerKind}
        compact
        className="size-5 rounded-none border-0 bg-transparent p-0"
      />
    );
  }
  return <PlugIcon className="size-4 text-muted-foreground" />;
}
