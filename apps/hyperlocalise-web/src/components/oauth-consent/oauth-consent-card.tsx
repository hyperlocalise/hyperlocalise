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
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  brandLogomarkDarkModeSvgSrc,
  brandLogomarkLightModeSvgSrc,
} from "@/lib/brand/brand-assets";
import { cn } from "@/lib/primitives/cn";

import { oauthConsentCardMessages } from "./oauth-consent-card.messages";

export function OauthPartnerLogoMark({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-background p-1.5",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * Centered card for connecting another app to Hyperlocalise: the app's mark and ours, a
 * title, a description, then the page's own content (a form, a status, an empty state).
 */
export function OauthConsentCard({
  partnerLogoSrc,
  partnerLogoAlt = "",
  partnerIcon,
  title,
  description,
  status,
  children,
}: (
  | { partnerLogoSrc: string; partnerLogoAlt: string; partnerIcon?: undefined }
  /** For an app whose logo we do not have. */
  | { partnerLogoSrc?: undefined; partnerLogoAlt?: undefined; partnerIcon: ReactNode }
) & {
  title: ReactNode;
  description?: ReactNode;
  /** Replaces the connector line between the marks, such as a spinner or a check. */
  status?: ReactNode;
  children?: ReactNode;
}) {
  const intl = useIntl();
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-6">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-resting">
        <Box display="flex" alignY="center" alignX="center" spacing="1.5u" paddingBottom="2u">
          <OauthPartnerLogoMark>
            {partnerLogoSrc ? (
              <Image
                src={partnerLogoSrc}
                alt={partnerLogoAlt}
                width={32}
                height={32}
                className="size-full object-contain"
              />
            ) : (
              partnerIcon
            )}
          </OauthPartnerLogoMark>
          {status ?? <span aria-hidden className="h-px w-6 shrink-0 bg-border" />}
          <OauthPartnerLogoMark>
            <Image
              src={brandLogomarkLightModeSvgSrc}
              alt={intl.formatMessage(oauthConsentCardMessages.hyperlocaliseLogoAlt)}
              width={32}
              height={32}
              className="size-full object-contain dark:hidden"
            />
            <Image
              src={brandLogomarkDarkModeSvgSrc}
              alt={intl.formatMessage(oauthConsentCardMessages.hyperlocaliseLogoAlt)}
              width={32}
              height={32}
              className="hidden size-full object-contain dark:block"
            />
          </OauthPartnerLogoMark>
        </Box>

        <Rows spacing="0.5u" textAlign="center">
          <Title tagName="h1" typographyRole="page-title" breakBehavior="word">
            {title}
          </Title>
          {description ? (
            <Text size="small" tone="subtle" wrapStyle="pretty">
              {description}
            </Text>
          ) : null}
        </Rows>

        {children}
      </div>
    </div>
  );
}

export function OauthConsentSelectField({
  fieldId,
  name,
  value,
  onValueChange,
  options,
}: {
  fieldId: string;
  name: string;
  value: string;
  onValueChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  const selected = options.find((option) => option.value === value);

  return (
    <>
      {/* Native POST: Hidden inputs of our Select are not reliable form participants. */}
      <input type="hidden" name={name} value={value} />
      <Select
        value={value}
        items={options}
        onValueChange={(next) => {
          if (next) {
            onValueChange(next);
          }
        }}
      >
        <SelectTrigger id={fieldId} width="full">
          <SelectValue>{selected?.label ?? value}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} label={option.label}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
