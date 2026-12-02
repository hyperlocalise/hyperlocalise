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
import Image from "next/image";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { brandLogomarkLightModeSvgSrc } from "@/lib/brand/brand-assets";
import { cn } from "@/lib/primitives/cn";

import { canvaOauthConsentMessages } from "./canva-oauth-consent.messages";

type ConsentWorkspaceOption = {
  organizationId: string;
  organizationName: string;
  organizationSlug: string | null;
};

function OauthPartnerLogoMark({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CanvaOauthConsentContent({
  hasRequest,
  workspaces,
  defaultOrganizationId,
}: {
  hasRequest: boolean;
  workspaces: ConsentWorkspaceOption[];
  defaultOrganizationId: string | null;
}) {
  const intl = useIntl();
  const defaultWorkspaceId =
    defaultOrganizationId && workspaces.some((w) => w.organizationId === defaultOrganizationId)
      ? defaultOrganizationId
      : (workspaces[0]?.organizationId ?? "");

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-6">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-sm">
        <div className="mb-5 flex items-center justify-center gap-3">
          <OauthPartnerLogoMark className="bg-background p-1.5">
            <Image
              src="/images/canva-logo.svg"
              alt={intl.formatMessage(canvaOauthConsentMessages.canvaLogoAlt)}
              width={32}
              height={32}
              className="size-full object-contain"
            />
          </OauthPartnerLogoMark>
          <span aria-hidden className="h-px w-6 shrink-0 bg-border" />
          <OauthPartnerLogoMark className="bg-background p-1.5">
            <Image
              src={brandLogomarkLightModeSvgSrc}
              alt={intl.formatMessage(canvaOauthConsentMessages.hyperlocaliseLogoAlt)}
              width={32}
              height={32}
              className="size-full object-contain"
            />
          </OauthPartnerLogoMark>
        </div>

        <div className="flex flex-col gap-2 text-center">
          <h1 className="text-xl font-semibold tracking-tight">
            <FormattedMessage {...canvaOauthConsentMessages.title} />
          </h1>
          <p className="text-sm text-muted-foreground">
            {hasRequest ? (
              <FormattedMessage {...canvaOauthConsentMessages.description} />
            ) : (
              <FormattedMessage {...canvaOauthConsentMessages.missingRequest} />
            )}
          </p>
        </div>

        {hasRequest && workspaces.length > 0 ? (
          <form
            method="post"
            action="/api/oauth/canva/consent"
            className="mt-5 flex flex-col gap-4"
          >
            <label className="flex flex-col gap-2 text-left text-sm font-medium text-foreground">
              <FormattedMessage {...canvaOauthConsentMessages.workspaceLabel} />
              <select
                name="organizationId"
                required
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                defaultValue={defaultWorkspaceId}
                aria-label={intl.formatMessage(canvaOauthConsentMessages.workspaceLabel)}
              >
                {workspaces.map((workspace) => (
                  <option key={workspace.organizationId} value={workspace.organizationId}>
                    {workspace.organizationName}
                    {workspace.organizationSlug ? ` (${workspace.organizationSlug})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-left text-sm text-muted-foreground">
              <FormattedMessage {...canvaOauthConsentMessages.autoCreateHint} />
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button type="submit">
                <FormattedMessage {...canvaOauthConsentMessages.allow} />
              </Button>
              <Button type="submit" variant="outline" formAction="/api/oauth/canva/deny">
                <FormattedMessage {...canvaOauthConsentMessages.deny} />
              </Button>
            </div>
          </form>
        ) : hasRequest ? (
          <p className="mt-5 text-center text-sm text-muted-foreground">
            <FormattedMessage {...canvaOauthConsentMessages.noWorkspaces} />
          </p>
        ) : null}
      </div>
    </div>
  );
}
