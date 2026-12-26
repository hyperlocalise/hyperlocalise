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
import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { cn } from "@/lib/primitives/cn";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";

type TmsProviderBrandMarkProps = {
  providerKind: string | null | undefined;
  compact?: boolean;
  colored?: boolean;
  className?: string;
};

export function TmsProviderBrandMark({
  providerKind,
  compact = false,
  colored = true,
  className,
}: TmsProviderBrandMarkProps) {
  const branding = getTmsProviderBranding(providerKind);

  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-lg border border-border bg-muted p-1.5 text-foreground",
        compact ? "size-7" : "size-8",
        className,
      )}
    >
      {branding.icon ? (
        <SimpleBrandIcon
          icon={branding.icon}
          colored={colored}
          className={compact ? "size-4" : "size-5"}
        />
      ) : (
        <IntegrationLogo src={branding.logo} className={compact ? "size-4.5" : "size-5"} />
      )}
    </span>
  );
}
