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
import { CheckCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { useMistake } from "@/components/ui/use-form-mistakes";
import { useViewOnly } from "@/components/ui/view-only-fields";

import type { JsonProblem, JsonResult } from "./flag-json";
import { jsonEditorMessages as messages } from "./json-editor.messages";

const MIN_EDITOR_LINES = 8;

export function JsonProblemText({ problem }: { problem: JsonProblem }) {
  return problem.kind === "duplicate" ? (
    <FormattedMessage {...messages.duplicateKey} values={{ key: problem.key }} />
  ) : (
    <FormattedMessage {...messages.invalidJson} />
  );
}

/** A JSON text field with line numbers. It never changes the text unless asked to format it. */
export function HyperlabJsonEditor({
  id,
  labelledBy,
  value,
  result,
  onChange,
  onFormat,
}: {
  id: string;
  labelledBy: string;
  value: string;
  result: JsonResult;
  onChange: (value: string) => void;
  onFormat: () => void;
}) {
  const lines = Math.max(value.split("\n").length, MIN_EDITOR_LINES);
  const viewOnly = useViewOnly();
  const statusId = `${id}-status`;
  useMistake(!result.ok);
  return (
    <Rows spacing="1u">
      <Row spacing="1u" alignX="end" wrap="wrap" constrainChildren={false}>
        {viewOnly ? null : (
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
        <CopyButton value={value}>
          <FormattedMessage {...messages.copyJson} />
        </CopyButton>
      </Row>
      <div
        dir="ltr"
        className="flex max-h-128 overflow-y-auto rounded-lg border border-input font-mono text-xs leading-5 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-inset focus-within:ring-ring/50"
      >
        <div
          aria-hidden
          className="shrink-0 border-e border-border px-3 py-2 text-end text-subtle-foreground select-none"
        >
          {Array.from({ length: lines }, (_, index) => (
            <Box key={index}>{index + 1}</Box>
          ))}
        </div>
        <textarea
          id={id}
          aria-labelledby={labelledBy}
          aria-describedby={statusId}
          aria-invalid={!result.ok}
          className="min-w-0 flex-1 resize-none overflow-x-auto overflow-y-hidden bg-transparent px-3 py-2 outline-none"
          rows={lines}
          wrap="off"
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          value={value}
          readOnly={viewOnly}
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
    </Rows>
  );
}
