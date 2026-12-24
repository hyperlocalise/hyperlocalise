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
  /** Tells the app that a part of the reply could not be drawn, so it can report it. */
  onError: (error: unknown) => void;
};

const panelTitleMessageByScope = {
  message: aiElementErrorBoundaryMessages.messageTitle,
  tool: aiElementErrorBoundaryMessages.toolTitle,
  reasoning: aiElementErrorBoundaryMessages.reasoningTitle,
  sources: aiElementErrorBoundaryMessages.sourcesTitle,
  "code-block": aiElementErrorBoundaryMessages.codeBlockTitle,
} as const;

function logAiElementError(scope: AiElementErrorBoundaryScope, error: Error, info: ErrorInfo) {
  console.error(`[chatting-with-ai:${scope}]`, {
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
    <div className={cn("my-2 w-full min-w-0", className)} data-ai-element-error={scope}>
      <Alert variant="destructive" announce="urgent">
        <WarningCircleIcon />
        <AlertTitle>
          <FormattedMessage {...panelTitleMessageByScope[scope]} />
        </AlertTitle>
        <AlertDescription spacing="1.5u">
          <p>
            <FormattedMessage {...aiElementErrorBoundaryMessages.description} />
          </p>
          {process.env.NODE_ENV !== "production" && errorMessage ? (
            <Text font="mono" size="xsmall" breakBehavior="word">
              {errorMessage}
            </Text>
          ) : null}
          <Button type="button" variant="secondary" size="sm" onClick={resetErrorBoundary}>
            <FormattedMessage {...aiElementErrorBoundaryMessages.retry} />
          </Button>
        </AlertDescription>
      </Alert>
    </div>
  );
}

/**
 * Goes around each part of an AI reply. When one part can't be drawn, it says so and offers to try
 * again, and the rest of the conversation stays.
 */
export function AiElementErrorBoundary({
  children,
  scope,
  className,
  resetKeys,
  onError,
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
        onError(error);
      }}
      resetKeys={resetKeys}
    >
      {children}
    </ErrorBoundary>
  );
}
