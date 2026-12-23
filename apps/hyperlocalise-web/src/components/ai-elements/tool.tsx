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
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ImageLightbox } from "@/components/ui/image-lightbox/image-lightbox";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import type { DynamicToolUIPart, ToolUIPart } from "ai";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  CircleIcon,
  ClockIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import type { ComponentProps, ReactNode } from "react";
import { isValidElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { AgentPulse } from "./agent-pulse";
import { CodeBlock } from "./code-block";
import { AiElementErrorBoundary } from "./ai-element-error-boundary";
import { toolMessages } from "./tool.messages";

export type ToolProps = ComponentProps<typeof Collapsible>;

export const Tool = ({ className, defaultOpen = false, ...props }: ToolProps) => (
  <Collapsible
    className={cn("group not-prose mb-1 w-full", className)}
    defaultOpen={defaultOpen}
    {...props}
  />
);

export type ToolPart = ToolUIPart | DynamicToolUIPart;

export type ToolHeaderProps = {
  title?: string;
  className?: string;
  /** Optional muted trailing detail. Overrides auto-derived input/status detail. */
  detail?: string;
  input?: ToolPart["input"];
} & (
  | { type: ToolUIPart["type"]; state: ToolUIPart["state"]; toolName?: never }
  | {
      type: DynamicToolUIPart["type"];
      state: DynamicToolUIPart["state"];
      toolName: string;
    }
);

const statusMessageKeys: Record<ToolPart["state"], keyof typeof toolMessages> = {
  "approval-requested": "statusApprovalRequested",
  "approval-responded": "statusApprovalResponded",
  "input-available": "statusInputAvailable",
  "input-streaming": "statusInputStreaming",
  "output-available": "statusOutputAvailable",
  "output-denied": "statusOutputDenied",
  "output-error": "statusOutputError",
};

const statusIcons: Record<ToolPart["state"], ReactNode> = {
  "approval-requested": <ClockIcon className="size-4 text-warning" />,
  "approval-responded": <CheckCircleIcon className="size-4 text-info" />,
  "input-available": <AgentPulse />,
  "input-streaming": <CircleIcon className="size-4" />,
  "output-available": <CheckCircleIcon className="size-4 text-success" />,
  "output-denied": <XCircleIcon className="size-4 text-warning" />,
  "output-error": <XCircleIcon className="size-4 text-destructive" />,
};

const INPUT_DETAIL_KEYS = [
  "path",
  "file",
  "filename",
  "filePath",
  "command",
  "query",
  "url",
  "name",
  "title",
  "pattern",
  "target",
] as const;

/** Pull a short, human-readable detail from tool input for the collapsed summary line. */
export function extractToolInputDetail(input: unknown): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return null;
  }

  const record = input as Record<string, unknown>;

  for (const key of INPUT_DETAIL_KEYS) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      return truncateDetail(value.trim());
    }
    // Storybook screenshots pass `{ target: { type, storyId } }`.
    if (key === "target" && value && typeof value === "object" && !Array.isArray(value)) {
      const storyId = (value as Record<string, unknown>).storyId;
      if (typeof storyId === "string" && storyId.trim()) {
        return truncateDetail(storyId.trim());
      }
    }
  }

  for (const value of Object.values(record)) {
    if (typeof value === "string" && value.trim() && value.length < 120) {
      return truncateDetail(value.trim());
    }
  }

  return null;
}

function truncateDetail(value: string, max = 64): string {
  if (value.length <= max) {
    return value;
  }
  return `${value.slice(0, max - 1)}…`;
}

export const ToolStatusBadge = ({ status }: { status: ToolPart["state"] }) => {
  const intl = useIntl();

  return (
    <Badge className="gap-1.5" variant="secondary">
      {statusIcons[status]}
      {intl.formatMessage(toolMessages[statusMessageKeys[status]])}
    </Badge>
  );
};

/** @deprecated Use `ToolStatusBadge` instead. */
export const getStatusBadge = (status: ToolPart["state"]) => <ToolStatusBadge status={status} />;

export const ToolHeader = ({
  className,
  title,
  type,
  state,
  toolName,
  detail,
  input,
  ...props
}: ToolHeaderProps) => {
  const intl = useIntl();
  const derivedName =
    type === "dynamic-tool"
      ? toolName
      : typeof type === "string"
        ? type.split("-").slice(1).join("-")
        : intl.formatMessage(toolMessages.fallbackName);

  const name = title ?? derivedName;
  const inputDetail = detail ?? extractToolInputDetail(input);
  // Match the screenshot: primary = action/subject, muted = trailing metadata only.
  // Prefer input detail as the muted trailer; fall back to status while in-flight/errored.
  const muted =
    inputDetail ??
    (state === "output-available"
      ? null
      : intl.formatMessage(toolMessages[statusMessageKeys[state]]));
  const isPending = state === "input-streaming" || state === "input-available";

  return (
    <CollapsibleTrigger
      className={cn(
        "flex w-full min-w-0 cursor-pointer items-baseline gap-1.5 py-0.5 text-start text-sm",
        className,
      )}
      {...props}
    >
      <Text tagName="span" flexSize="fixed" tone="content" size="inherit">
        {name}
      </Text>
      {muted ? (
        <span
          className={cn("min-w-0 truncate text-muted-foreground", isPending && "agent-shimmer")}
        >
          {muted}
        </span>
      ) : null}
    </CollapsibleTrigger>
  );
};

export type ToolContentProps = ComponentProps<typeof CollapsibleContent>;

export const ToolContent = ({ className, children, ...props }: ToolContentProps) => (
  <CollapsibleContent
    className={cn("space-y-3 py-2 text-popover-foreground", className)}
    {...props}
  >
    {children}
  </CollapsibleContent>
);

export type ToolInputProps = ComponentProps<"div"> & {
  input: ToolPart["input"];
  /** When false, keep the JSON parameters collapsed (preferred for image tools). */
  defaultOpen?: boolean;
};

/** `JSON.stringify(undefined)` returns `undefined`, which crashes CodeBlock's `.split`. */
export function serializeToolJson(value: unknown): string {
  if (value === undefined) {
    return "{}";
  }

  try {
    const serialized = JSON.stringify(value, null, 2);
    return typeof serialized === "string" ? serialized : "{}";
  } catch {
    return "{}";
  }
}

function ToolJsonSection({
  label,
  code,
  defaultOpen = false,
  className,
}: {
  label: ReactNode;
  code: string;
  defaultOpen?: boolean;
  className?: string;
}) {
  return (
    <Collapsible defaultOpen={defaultOpen} className={cn("overflow-hidden", className)}>
      <CollapsibleTrigger className="group flex w-full cursor-pointer items-center gap-1.5 py-0.5 text-start">
        <ArrowRightIcon className="size-3.5 shrink-0 text-muted-foreground transition-transform group-aria-expanded:rotate-90" />
        <span className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
          {label}
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-2">
        <Box borderRadius="standard" background="faint">
          <AiElementErrorBoundary scope="code-block" resetKeys={[code]}>
            <CodeBlock code={code} language="json" />
          </AiElementErrorBoundary>
        </Box>
      </CollapsibleContent>
    </Collapsible>
  );
}

export const ToolInput = ({ className, input, defaultOpen = true, ...props }: ToolInputProps) => {
  const serializedInput = serializeToolJson(input);

  return (
    <div className={cn(className)} {...props}>
      <ToolJsonSection
        label={<FormattedMessage {...toolMessages.parameters} />}
        code={serializedInput}
        defaultOpen={defaultOpen}
      />
    </div>
  );
};

export type ToolOutputProps = ComponentProps<"div"> & {
  output: ToolPart["output"];
  errorText: ToolPart["errorText"];
  /** When false, keep the JSON result collapsed (preferred when an image is shown). */
  defaultOpen?: boolean;
};

type ImageToolOutput = {
  url: string;
  filename?: string;
  contentType?: string;
};

export function getImageToolOutput(output: unknown): ImageToolOutput | null {
  if (!output || typeof output !== "object" || isValidElement(output)) {
    return null;
  }

  const record = output as Record<string, unknown>;
  if (record.success !== true || typeof record.url !== "string" || !record.url) {
    return null;
  }

  const contentType = typeof record.contentType === "string" ? record.contentType : "";
  const filename = typeof record.filename === "string" ? record.filename : undefined;
  const looksLikeImage =
    contentType.toLowerCase().startsWith("image/") ||
    Boolean(filename && /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(filename));

  if (!looksLikeImage) {
    return null;
  }

  return {
    url: record.url,
    filename,
    contentType: contentType || undefined,
  };
}

export const ToolOutput = ({
  className,
  output,
  errorText,
  defaultOpen,
  ...props
}: ToolOutputProps) => {
  const intl = useIntl();

  if (!(output || errorText)) {
    return null;
  }

  const imageOutput = getImageToolOutput(output);
  const imageAlt = imageOutput?.filename || intl.formatMessage(toolMessages.resultImageAlt);
  const jsonDefaultOpen = defaultOpen ?? !imageOutput;
  let serializedOutput: string | null = null;

  if (typeof output === "object" && !isValidElement(output)) {
    serializedOutput = serializeToolJson(output);
  } else if (typeof output === "string") {
    serializedOutput = output;
  }

  return (
    <div className={cn("space-y-3", className)} {...props}>
      {imageOutput ? (
        <ImageLightbox
          alt={imageAlt}
          imageUrl={imageOutput.url}
          title={imageOutput.filename}
          trigger={
            <div className="group overflow-hidden rounded-md border border-border bg-background">
              {/* tool screenshot URLs are session-authenticated app proxy paths */}
              <img
                src={imageOutput.url}
                alt={imageAlt}
                className="max-h-96 w-full object-contain transition-opacity group-hover:opacity-95"
              />
            </div>
          }
        />
      ) : null}

      {errorText ? (
        <div className="space-y-2">
          <span className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
            <FormattedMessage {...toolMessages.error} />
          </span>
          <div className="overflow-x-auto rounded-md bg-destructive-muted p-3 text-destructive text-xs">
            {errorText}
          </div>
        </div>
      ) : null}

      {serializedOutput ? (
        <ToolJsonSection
          label={<FormattedMessage {...toolMessages.result} />}
          code={serializedOutput}
          defaultOpen={jsonDefaultOpen}
        />
      ) : null}

      {output && !serializedOutput && !imageOutput ? (
        <Box
          overflow="scrollX"
          borderRadius="standard"
          background="faint"
          textTone="content"
          textSize="xsmall"
        >
          <div>{output as ReactNode}</div>
        </Box>
      ) : null}
    </div>
  );
};
