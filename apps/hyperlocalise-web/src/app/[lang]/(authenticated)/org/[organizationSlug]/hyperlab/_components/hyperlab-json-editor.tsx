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
import { CheckCircleIcon, CopyIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

import type { JsonProblem, JsonResult } from "./hyperlab-json";
import { hyperlabLibraryMessages as messages } from "./hyperlab-library.messages";

const MIN_EDITOR_LINES = 8;

export function JsonProblemText({ problem }: { problem: JsonProblem }) {
  return problem.kind === "duplicate" ? (
    <FormattedMessage {...messages.duplicateKey} values={{ key: problem.key }} />
  ) : (
    <FormattedMessage {...messages.invalidJson} />
  );
}

export function useCopyText() {
  const intl = useIntl();
  return async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(intl.formatMessage(messages.copied));
    } catch {
      toast.error(intl.formatMessage(messages.copyFailed));
    }
  };
}

/** A JSON text field with line numbers. It never changes the text unless asked to format it. */
export function HyperlabJsonEditor({
  id,
  labelledBy,
  value,
  result,
  disabled,
  onChange,
  onFormat,
}: {
  id: string;
  labelledBy: string;
  value: string;
  result: JsonResult;
  disabled: boolean;
  onChange: (value: string) => void;
  onFormat: () => void;
}) {
  const copy = useCopyText();
  const lines = Math.max(value.split("\n").length, MIN_EDITOR_LINES);
  const statusId = `${id}-status`;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap justify-end gap-2">
        {disabled ? null : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!result.ok}
            onClick={onFormat}
          >
            <FormattedMessage {...messages.formatJson} />
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" onClick={() => void copy(value)}>
          <CopyIcon data-icon="inline-start" />
          <FormattedMessage {...messages.copyJson} />
        </Button>
      </div>
      <div
        dir="ltr"
        className="flex max-h-128 overflow-y-auto rounded-lg border border-input font-mono text-xs leading-5 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50"
      >
        <div
          aria-hidden
          className="shrink-0 border-e border-border px-3 py-2 text-end text-subtle-foreground select-none"
        >
          {Array.from({ length: lines }, (_, index) => (
            <div key={index}>{index + 1}</div>
          ))}
        </div>
        <textarea
          id={id}
          aria-labelledby={labelledBy}
          aria-describedby={statusId}
          aria-invalid={!result.ok}
          className="min-w-0 flex-1 resize-none overflow-x-auto overflow-y-hidden bg-transparent px-3 py-2 outline-none disabled:opacity-70"
          rows={lines}
          wrap="off"
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      <p
        id={statusId}
        role="status"
        className={
          result.ok
            ? "flex items-center gap-1 text-xs text-muted-foreground"
            : "text-xs text-destructive"
        }
      >
        {result.ok ? (
          <>
            <CheckCircleIcon aria-hidden />
            <FormattedMessage {...messages.validJson} />
          </>
        ) : (
          <JsonProblemText problem={result.problem} />
        )}
      </p>
    </div>
  );
}
