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
import { FormattedMessage, useIntl } from "react-intl";

import { TmsUserConnectionErrorPanel } from "@/components/app-shell/tms-user-connection-prompt";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { TypographyP } from "@/components/ui/typography";
import { capturePostHogClientException } from "@/lib/analytics/posthog-client";
import { cn } from "@/lib/primitives/cn";
import { isTmsUserConnectionRequiredError } from "@/lib/providers/credentials/tms-user-connection-shared";

import { projectFilesErrorBoundaryMessages as messages } from "./project-files-error-boundary.messages";

function logProjectFilesPanelError(scope: "tree" | "detail", error: Error, info: ErrorInfo) {
  console.error(`[project-files:${scope}]`, {
    name: error.name,
    message: error.message,
    stack: error.stack,
    componentStack: info.componentStack,
  });
}

function ProjectFilesPanelFallback({
  error,
  resetErrorBoundary,
  organizationSlug,
  scope,
  className,
}: FallbackProps & {
  organizationSlug: string;
  scope: "tree" | "detail";
  className?: string;
}) {
  const intl = useIntl();

  if (isTmsUserConnectionRequiredError(error)) {
    return (
      <div className={cn("p-4", className)}>
        <TmsUserConnectionErrorPanel
          organizationSlug={organizationSlug}
          resource="files"
          error={error}
        />
      </div>
    );
  }

  const errorMessage =
    error instanceof Error ? error.message : intl.formatMessage(messages.loadFailedFallback);

  return (
    <div className={cn("flex min-h-48 flex-col justify-center gap-3 p-4", className)} role="alert">
      <Row spacing="1u" alignY="start" width="auto">
        <WarningCircleIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
        <Rows spacing="0.5u">
          <TypographyP tone="critical" size="small" weight="medium">
            {scope === "tree" ? (
              <FormattedMessage {...messages.treeFailed} />
            ) : (
              <FormattedMessage {...messages.detailFailed} />
            )}
          </TypographyP>
          <TypographyP size="small" tone="subtle">
            {errorMessage}
          </TypographyP>
        </Rows>
      </Row>
      <Button
        type="button"
        variant="outline"
        size="sm"
        width="content"
        onClick={resetErrorBoundary}
      >
        <FormattedMessage {...messages.tryAgain} />
      </Button>
    </div>
  );
}

export function ProjectFilesErrorBoundary({
  children,
  organizationSlug,
  scope,
  className,
  resetKeys,
  onReset,
}: {
  children: ReactNode;
  organizationSlug: string;
  scope: "tree" | "detail";
  className?: string;
  resetKeys?: readonly unknown[];
  onReset?: () => void;
}) {
  return (
    <ErrorBoundary
      fallbackRender={(fallbackProps) => (
        <ProjectFilesPanelFallback
          {...fallbackProps}
          organizationSlug={organizationSlug}
          scope={scope}
          className={className}
        />
      )}
      onError={(error, info) => {
        if (error instanceof Error) {
          logProjectFilesPanelError(scope, error, info);
        }
        if (isTmsUserConnectionRequiredError(error)) {
          return;
        }
        capturePostHogClientException(error, {
          source: "component_error_boundary",
          feature: "project_files",
        });
      }}
      onReset={onReset}
      resetKeys={resetKeys ? [...resetKeys] : undefined}
    >
      {children}
    </ErrorBoundary>
  );
}
