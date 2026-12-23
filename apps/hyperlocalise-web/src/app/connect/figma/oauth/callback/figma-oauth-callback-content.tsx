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
import { CheckIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { OauthConsentCard } from "@/components/oauth-consent/oauth-consent-card";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Spinner } from "@/components/ui/spinner";

import { figmaOauthCallbackMessages as messages } from "./figma-oauth-callback.messages";

export type FigmaOauthCallbackState =
  | { kind: "pending" }
  | { kind: "connected" }
  | { kind: "denied" }
  | { kind: "failed"; detail?: string }
  | { kind: "missing" };

function StatusBadge({ state }: { state: FigmaOauthCallbackState }) {
  if (state.kind === "pending") {
    return (
      <span className="flex size-6 shrink-0 items-center justify-center text-muted-foreground">
        <Spinner size="lg" />
      </span>
    );
  }
  const ok = state.kind === "connected";
  return (
    <span
      aria-hidden
      className={
        ok
          ? "flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-solid text-primary-foreground"
          : "flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
      }
    >
      {ok ? (
        <CheckIcon weight="bold" className="size-3.5" />
      ) : (
        <XIcon weight="bold" className="size-3.5" />
      )}
    </span>
  );
}

const COPY = {
  pending: { title: messages.pendingTitle, description: messages.pendingDescription },
  connected: { title: messages.connectedTitle, description: messages.connectedDescription },
  denied: { title: messages.deniedTitle, description: messages.deniedDescription },
  failed: { title: messages.failedTitle, description: messages.failedDescription },
  missing: { title: messages.failedTitle, description: messages.missingDescription },
} as const;

/** The tab Figma opens for sign-in lands here; the plugin polls for the result. */
export function FigmaOauthCallbackContent({ state }: { state: FigmaOauthCallbackState }) {
  const intl = useIntl();
  const copy = COPY[state.kind];

  return (
    <OauthConsentCard
      partnerLogoSrc="/images/figma-logo.svg"
      partnerLogoAlt={intl.formatMessage(messages.figmaLogoAlt)}
      status={<StatusBadge state={state} />}
      title={<FormattedMessage {...copy.title} />}
      description={<FormattedMessage {...copy.description} />}
    >
      <VisuallyHidden tagName="div" role="status" aria-live="polite">
        {intl.formatMessage(copy.title)}
      </VisuallyHidden>
      {state.kind === "failed" && state.detail ? (
        <p className="mt-4 rounded-lg border border-border bg-muted-faint px-3 py-2 text-start text-xs break-words text-muted-foreground">
          <FormattedMessage {...messages.errorDetail} values={{ detail: state.detail }} />
        </p>
      ) : null}
      {state.kind !== "pending" ? (
        <Box display="flex" alignX="center" paddingTop="2.5u">
          <Button
            variant={state.kind === "connected" ? "default" : "outline"}
            onClick={() => window.close()}
          >
            <FormattedMessage {...messages.closeTab} />
          </Button>
        </Box>
      ) : null}
    </OauthConsentCard>
  );
}
