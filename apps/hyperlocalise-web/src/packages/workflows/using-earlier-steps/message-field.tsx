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
import { useMemo } from "react";

import { listUpstreamLists } from "@/lib/visual-workflows/editor/visual-workflow-upstream-lists";
import type { VisualWorkflowRfNode } from "@/lib/visual-workflows/schema/types";

import { WorkflowBoundField, type BoundPort } from "./bound-field";

/**
 * The message of a Slack or email step: text that reads fields of earlier steps, and can also
 * hold a list block that prints one line for each item of a list an earlier step gives.
 */
export function WorkflowMessageField({
  id,
  label,
  optional = false,
  value,
  onChange,
  invalid = false,
  nodes,
  port,
}: {
  id: string;
  label: string;
  /** People can leave it empty. */
  optional?: boolean;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  /** The workflow's steps, which say what the lists before this step hold. */
  nodes: readonly VisualWorkflowRfNode[];
  port: BoundPort;
}) {
  const lists = useMemo(
    () => listUpstreamLists({ fields: port.fields, nodes }),
    [port.fields, nodes],
  );
  return (
    <WorkflowBoundField
      id={id}
      label={label}
      optional={optional}
      value={value}
      onChange={onChange}
      invalid={invalid}
      multiline
      lists={lists}
      port={port}
    />
  );
}
