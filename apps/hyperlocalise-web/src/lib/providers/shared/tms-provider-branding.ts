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
import type { SimpleIcon } from "simple-icons";
import { siCrowdin } from "simple-icons";

import { brandLogomarkSrc } from "@/lib/brand/brand-assets";

export type TmsProviderBranding = {
  logo: string;
  name: string;
  icon?: SimpleIcon;
};

const TMS_PROVIDER_BRANDING: Record<string, TmsProviderBranding> = {
  crowdin: {
    logo: "/images/tms/crowdin.png",
    name: "Crowdin",
    icon: siCrowdin,
  },
  lokalise: {
    logo: "/images/tms/lokalise-mark.svg",
    name: "Lokalise",
  },
  phrase: {
    logo: "/images/tms/phrase-mark.png",
    name: "Phrase",
  },
  smartling: {
    logo: "/images/tms/smartling-mark.svg",
    name: "Smartling",
  },
  native: {
    logo: brandLogomarkSrc,
    name: "Hyperlocalise",
  },
};

const NATIVE_BRANDING = TMS_PROVIDER_BRANDING.native;

export function hasTmsProviderBranding(providerKind: string): boolean {
  return Object.hasOwn(TMS_PROVIDER_BRANDING, providerKind);
}

export function getTmsProviderBranding(
  providerKind: string | null | undefined,
): TmsProviderBranding {
  if (!providerKind) {
    return NATIVE_BRANDING;
  }

  return (
    TMS_PROVIDER_BRANDING[providerKind] ?? {
      logo: NATIVE_BRANDING.logo,
      name: providerKind.charAt(0).toUpperCase() + providerKind.slice(1),
    }
  );
}
