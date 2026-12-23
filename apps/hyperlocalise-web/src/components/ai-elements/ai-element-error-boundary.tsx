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

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { capturePostHogClientException } from "@/lib/analytics/posthog-client";
import { cn } from "@/lib/primitives/cn";
import { Text } from "@/components/ui/typography";

import { aiElementErrorBoundaryMessages } from "./ai-element-error-boundary.messages";

export type AiElementErrorBoundaryScope =
  | "message"
  | "tool"
  | "reasoning"
  | "sources"
  | "code-block";

type AiElementErrorBoundaryProps = {
  children: ReactNode;
  scope: AiElementErrorBoundaryScope;
  className?: string;
  resetKeys?: unknown[];
};

const panelTitleMessageByScope = {
  message: aiElementErrorBoundaryMessages.messageTitle,
  tool: aiElementErrorBoundaryMessages.toolTitle,
  reasoning: aiElementErrorBoundaryMessages.reasoningTitle,
  sources: aiElementErrorBoundaryMessages.sourcesTitle,
  "code-block": aiElementErrorBoundaryMessages.codeBlockTitle,
} as const;

function logAiElementError(scope: AiElementErrorBoundaryScope, error: Error, info: ErrorInfo) {
  console.error(`[ai-elements:${scope}]`, {
    name: error.name,
    message: error.message,
    stack: error.stack,
    componentStack: info.componentStack,
  });
}

function AiElementErrorFallback({
  error,
  resetErrorBoundary,
  scope,
  className,
}: FallbackProps & { scope: AiElementErrorBoundaryScope; className?: string }) {
  const errorMessage = error instanceof Error ? error.message : null;

  return (
    <div
      className={cn("my-2 w-full min-w-0", className)}
      role="alert"
      data-ai-element-error={scope}
    >
      <Alert variant="destructive" className="max-w-full">
        <WarningCircleIcon />
        <AlertTitle>
          <FormattedMessage {...panelTitleMessageByScope[scope]} />
        </AlertTitle>
        <AlertDescription className="space-y-3">
          <p>
            <FormattedMessage {...aiElementErrorBoundaryMessages.description} />
          </p>
          {process.env.NODE_ENV !== "production" && errorMessage ? (
            <Text font="mono" size="xsmall" breakBehavior="word">
              {errorMessage}
            </Text>
          ) : null}
          <Button type="button" variant="outline" size="sm" onClick={resetErrorBoundary}>
            <FormattedMessage {...aiElementErrorBoundaryMessages.retry} />
          </Button>
        </AlertDescription>
      </Alert>
    </div>
  );
}

export function AiElementErrorBoundary({
  children,
  scope,
  className,
  resetKeys,
}: AiElementErrorBoundaryProps) {
  return (
    <ErrorBoundary
      fallbackRender={(fallbackProps) => (
        <AiElementErrorFallback {...fallbackProps} scope={scope} className={className} />
      )}
      onError={(error, info) => {
        if (error instanceof Error) {
          logAiElementError(scope, error, info);
        }
        capturePostHogClientException(error, {
          source: "component_error_boundary",
          feature: "ai_element",
        });
      }}
      resetKeys={resetKeys}
    >
      {children}
    </ErrorBoundary>
  );
}
