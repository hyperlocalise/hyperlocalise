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
import { useId, useRef } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button, ButtonChevron } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import {
  WorkflowTemplateEditor,
  type WorkflowTemplateEditorHandle,
} from "@/packages/workflows/using-earlier-steps/template-editor";

import type { EmailTextProblem, EmailVariable } from "./emails";
import { writingEmailsMessages as messages } from "./writing-emails.messages";

const VARIABLE_NAMES: Record<EmailVariable, MessageDescriptor> = {
  recipient: messages.variableRecipient,
  title: messages.variableTitle,
  actor: messages.variableActor,
  project: messages.variableProject,
  words: messages.variableWords,
  due: messages.variableDue,
  workspace: messages.variableWorkspace,
};

/**
 * One text of an email. What is filled in for each email shows as a chip. Insert or typing `{{`
 * adds one.
 */
export function EmailTextField({
  label,
  value,
  onChange,
  variables,
  problem,
  placeholder,
  multiline = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  variables: readonly EmailVariable[];
  problem: EmailTextProblem | null;
  placeholder?: string;
  multiline?: boolean;
}) {
  const intl = useIntl();
  const id = useId();
  const labelId = `${id}-label`;
  const problemId = `${id}-problem`;
  const editorRef = useRef<WorkflowTemplateEditorHandle>(null);
  const insertedRef = useRef(false);

  // The editor finds and shows a field by its path, so that is the name people read.
  const fields = variables.map((variable) => ({
    nodeId: "email",
    trigger: false,
    path: intl.formatMessage(VARIABLE_NAMES[variable]),
    type: "string" as const,
    optional: false,
    observed: false,
    sample: variable,
  }));
  const describe = (raw: string) => {
    const name = raw.replace(/^\{\{|\}\}$/g, "").trim();
    const field = fields.find(({ sample }) => sample === name);
    return {
      step: null,
      field: field?.path ?? name,
      title: field?.path ?? intl.formatMessage(messages.unknownChip, { name }),
      nodeId: null,
      broken: !field,
    };
  };

  return (
    <Rows spacing="1u">
      <Row spacing="1u" alignX="spaceBetween" alignY="center">
        <Label id={labelId} onClick={() => editorRef.current?.focus()}>
          {label}
        </Label>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="xs"
                aria-label={intl.formatMessage(messages.insertNamed, { field: label })}
              />
            }
          >
            <FormattedMessage {...messages.insert} />
            <ButtonChevron />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            // After a pick, people go on typing. Escape goes back to the button.
            finalFocus={() => {
              if (!insertedRef.current) return undefined;
              insertedRef.current = false;
              return document.getElementById(id);
            }}
          >
            {fields.map((field) => (
              <DropdownMenuItem
                key={field.sample}
                onClick={() => {
                  insertedRef.current = true;
                  editorRef.current?.insert(field);
                }}
              >
                {field.path}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </Row>
      <WorkflowTemplateEditor
        ref={editorRef}
        id={id}
        labelId={labelId}
        describedBy={problem ? problemId : undefined}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        invalid={problem !== null}
        multiline={multiline}
        ownUndo
        fields={fields}
        toReference={(field) => `{{${String(field.sample)}}}`}
        stepTitle={() => intl.formatMessage(messages.insertGroup)}
        describeReference={describe}
        renderField={(field) => field.path}
        emptyLabel={intl.formatMessage(messages.insertEmpty)}
      />
      {problem ? (
        <Text id={problemId} role="alert" size="small" tone="critical">
          <ProblemText problem={problem} />
        </Text>
      ) : null}
    </Rows>
  );
}

function ProblemText({ problem }: { problem: EmailTextProblem }) {
  switch (problem.kind) {
    case "too_long":
      return <FormattedMessage {...messages.tooLong} values={{ limit: problem.limit }} />;
    case "web_address":
      return <FormattedMessage {...messages.webAddress} values={{ found: problem.found }} />;
    case "unknown_variable":
      return <FormattedMessage {...messages.unknownVariable} values={{ found: problem.found }} />;
  }
}
