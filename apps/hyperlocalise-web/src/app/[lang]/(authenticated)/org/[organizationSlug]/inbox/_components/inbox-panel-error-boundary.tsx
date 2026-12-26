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
import { WarningCircleIcon } from "@phosphor-icons/react";
import { type ErrorInfo, type ReactNode } from "react";
import { ErrorBoundary, type FallbackProps } from "react-error-boundary";
import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { capturePostHogClientException } from "@/lib/analytics/posthog-client";
import { cn } from "@/lib/primitives/cn";
import { Text } from "@/components/ui/typography";

import { inboxPanelErrorBoundaryMessages } from "./inbox-panel-error-boundary.messages";

export type InboxPanelErrorBoundaryScope = "list" | "messages" | "composer";

type InboxPanelErrorBoundaryProps = {
  children: ReactNode;
  scope: InboxPanelErrorBoundaryScope;
  className?: string;
  resetKeys?: unknown[];
};

const panelTitleMessageByScope = {
  list: inboxPanelErrorBoundaryMessages.listTitle,
  messages: inboxPanelErrorBoundaryMessages.messagesTitle,
  composer: inboxPanelErrorBoundaryMessages.composerTitle,
} as const;

function logInboxPanelError(scope: InboxPanelErrorBoundaryScope, error: Error, info: ErrorInfo) {
  console.error(`[inbox:${scope}]`, {
    name: error.name,
    message: error.message,
    stack: error.stack,
    componentStack: info.componentStack,
  });
}

function InboxPanelErrorFallback({
  error,
  resetErrorBoundary,
  scope,
  className,
}: FallbackProps & { scope: InboxPanelErrorBoundaryScope; className?: string }) {
  const errorMessage = error instanceof Error ? error.message : null;

  return (
    <div
      className={cn(
        "flex h-full min-h-0 min-w-0 flex-col items-center justify-center p-4",
        className,
      )}
      role="alert"
      data-inbox-panel-error={scope}
    >
      <Box width="full" maxWidth="form">
        <Alert variant="destructive">
          <WarningCircleIcon />
          <AlertTitle>
            <FormattedMessage {...panelTitleMessageByScope[scope]} />
          </AlertTitle>
          <AlertDescription spacing="1.5u">
            <Text size="inherit">
              <FormattedMessage {...inboxPanelErrorBoundaryMessages.description} />
            </Text>
            {process.env.NODE_ENV !== "production" && errorMessage ? (
              <Text font="mono" size="xsmall" breakBehavior="word">
                {errorMessage}
              </Text>
            ) : null}
            <Button type="button" variant="outline" size="sm" onClick={resetErrorBoundary}>
              <FormattedMessage {...inboxPanelErrorBoundaryMessages.retry} />
            </Button>
          </AlertDescription>
        </Alert>
      </Box>
    </div>
  );
}

export function InboxPanelErrorBoundary({
  children,
  scope,
  className,
  resetKeys,
}: InboxPanelErrorBoundaryProps) {
  return (
    <ErrorBoundary
      fallbackRender={(fallbackProps) => (
        <InboxPanelErrorFallback {...fallbackProps} scope={scope} className={className} />
      )}
      onError={(error, info) => {
        if (error instanceof Error) {
          logInboxPanelError(scope, error, info);
        }
        capturePostHogClientException(error, {
          source: "component_error_boundary",
          feature: "inbox_panel",
        });
      }}
      resetKeys={resetKeys}
    >
      {children}
    </ErrorBoundary>
  );
}
