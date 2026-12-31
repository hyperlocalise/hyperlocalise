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
import { BracketsCurlyIcon, PlugIcon } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";
import {
  listBlockTemplate,
  LIST_BLOCK_DEFAULT_LIMIT,
  splitTemplate,
  type UpstreamField,
} from "@/lib/visual-workflows/editor/visual-workflow-upstream-fields";
import type { UpstreamList } from "@/lib/visual-workflows/editor/visual-workflow-upstream-lists";
import type { WorkflowValueType } from "@/lib/visual-workflows/schema/types";

import { VALUE_TYPE_CLASS } from "./value-type-class";
import { usingEarlierStepsMessages as messages } from "./using-earlier-steps.messages";
import { WorkflowInsertListButton } from "./inserting-lists/insert-list-button";
import { listBlockMessages as listMessages } from "./inserting-lists/list-block.messages";
import {
  WorkflowTemplateEditor,
  type FieldReferenceDescription,
  type WorkflowTemplateEditorHandle,
} from "./template-editor";

/** A setting that a wire or an earlier step's field can feed: its port, and what feeds it. */
export type BoundPort = {
  id: string;
  type: WorkflowValueType;
  required: boolean;
  /** What gives the setting its value, shown in place of its editor. */
  source?: {
    /** The step the value comes from, marked on the canvas under the pointer. */
    nodeId?: string;
    label: string;
    detail?: string;
    removeLabel: string;
    onRemove?: () => void;
  };
  /** The fields of earlier steps that can be put into the text. */
  fields: readonly UpstreamField[];
  stepTitle: (nodeId: string) => string;
  /** Whether a step runs before this one, so its fields can be read here. */
  runsBefore?: (nodeId: string) => boolean;
  /** The trigger step, whose fields are read as `trigger.<path>`. */
  triggerId?: string;
  /** Called with the step a value under the pointer comes from, and with null when it leaves. */
  onPoint?: (nodeId: string | null) => void;
};

const SAMPLE_LENGTH = 40;

function sampleText(value: unknown): string {
  if (value === undefined) return "";
  const text = typeof value === "string" ? value : (JSON.stringify(value) ?? "");
  return text.length > SAMPLE_LENGTH ? `${text.slice(0, SAMPLE_LENGTH - 1)}…` : text;
}

/** The mark beside a setting's label: the port on the card, hollow until something feeds it. */
export function PortMark({ type, filled }: { type: WorkflowValueType; filled: boolean }) {
  return (
    <span
      aria-hidden
      data-slot="port-mark"
      data-filled={filled || undefined}
      className={cn(
        "inline-block size-2.5 shrink-0 rounded-full border-[1.5px] border-current",
        filled ? "bg-current" : "bg-background",
        VALUE_TYPE_CLASS[type],
      )}
    />
  );
}

/** A field in a menu of earlier steps' fields: its port, path, type and last value. */
function FieldOption({ field }: { field: UpstreamField }) {
  return (
    <>
      <PortMark type={field.type} filled />
      <Text tagName="span" minWidth="0" lineClamp={1} font="mono" size="xsmall">
        {field.path}
      </Text>
      <Text tagName="span" size="xsmall" tone="subtle">
        {field.type}
      </Text>
      <Box tagName="span" pushToEnd minWidth="0">
        <Text
          tagName="span"
          display="block"
          maxWidth="7rem"
          lineClamp={1}
          size="xsmall"
          tone="subtle"
        >
          {sampleText(field.sample)}
        </Text>
      </Box>
    </>
  );
}

/**
 * A setting that can be typed, can read fields of earlier steps inside its text, or can be fed
 * by a wire. Fed, it shows its source in place of the editor. Typed, the fields it reads show as
 * pills, while it is edited too; `{{` or the Insert button adds one.
 */
export function WorkflowBoundField({
  id,
  label,
  optional = false,
  value,
  onChange,
  placeholder,
  invalid = false,
  description,
  multiline = false,
  editable = true,
  autoFocus = false,
  lists = [],
  port,
}: {
  id: string;
  label: string;
  /** People can leave it empty. */
  optional?: boolean;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  invalid?: boolean;
  description?: string;
  multiline?: boolean;
  /** Off for a setting that only a wire can feed. */
  editable?: boolean;
  /** The text takes focus when it first appears. */
  autoFocus?: boolean;
  /** The lists a list block can print, for a message; with any, the field offers Insert list. */
  lists?: readonly UpstreamList[];
  port: BoundPort;
}) {
  const intl = useIntl();
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const editorRef = useRef<WorkflowTemplateEditorHandle>(null);
  const labelId = `${id}-label`;

  const canInsert = editable && (port.type === "string" || port.type === "unknown");
  const canInsertList = canInsert && multiline && lists.length > 0;
  const needle = search.trim().toLowerCase();
  const shownFields = port.fields.filter(
    (field) =>
      !needle || `${port.stepTitle(field.nodeId)} ${field.path}`.toLowerCase().includes(needle),
  );
  const groups = [...new Set(shownFields.map((field) => field.nodeId))].map((nodeId) => ({
    nodeId,
    title: port.stepTitle(nodeId),
    fields: shownFields.filter((field) => field.nodeId === nodeId),
  }));
  const insert = (field: UpstreamField) => {
    setMenuOpen(false);
    setSearch("");
    editorRef.current?.insert(field);
  };
  const point = (nodeId: string | null | undefined) => port.onPoint?.(nodeId ?? null);
  const describeReference = (raw: string): FieldReferenceDescription => {
    const segment = splitTemplate(raw).find((entry) => entry.kind === "reference");
    // The parts of a list block read as what they do, not as the tags they are typed as.
    if (segment?.kind === "reference" && segment.block === "end") {
      const title = intl.formatMessage(listMessages.listEnd);
      return { step: null, field: title, title, nodeId: null, broken: false };
    }
    if (segment?.kind === "reference" && segment.block === "item") {
      const field = segment.path.join(".") || intl.formatMessage(listMessages.listItemWhole);
      return {
        step: intl.formatMessage(listMessages.listItemStep),
        field,
        title: intl.formatMessage(listMessages.listItemTitle, { field }),
        nodeId: null,
        broken: false,
      };
    }
    if (segment?.kind === "reference" && segment.block === "each") {
      const nodeId = segment.trigger ? (port.triggerId ?? null) : segment.nodeId;
      const known = segment.trigger || segment.nodeId !== null;
      const stepName = !known
        ? null
        : nodeId
          ? port.stepTitle(nodeId)
          : intl.formatMessage(messages.triggerBadge);
      const broken =
        known && (nodeId === null || (port.runsBefore ? !port.runsBefore(nodeId) : false));
      const reference = [stepName, ...segment.path].filter(Boolean).join(" › ");
      return {
        step: stepName
          ? intl.formatMessage(listMessages.listStartStep, { step: stepName })
          : intl.formatMessage(listMessages.listStartStepless),
        field: intl.formatMessage(listMessages.listStartField, {
          list: segment.path.join("."),
          limit: segment.limit ?? LIST_BLOCK_DEFAULT_LIMIT,
        }),
        title: broken
          ? intl.formatMessage(messages.fieldReferenceUnavailable, { reference })
          : intl.formatMessage(listMessages.listStartTitle, { reference }),
        nodeId,
        broken,
      };
    }
    if (!segment || segment.kind !== "reference" || (!segment.trigger && !segment.nodeId)) {
      return { step: null, field: raw, title: raw, nodeId: null, broken: false };
    }
    const nodeId = segment.trigger ? (port.triggerId ?? null) : segment.nodeId;
    const step = segment.trigger
      ? port.triggerId
        ? port.stepTitle(port.triggerId)
        : intl.formatMessage(messages.triggerBadge)
      : port.stepTitle(segment.nodeId!);
    const field = segment.path.join(".");
    const broken = nodeId === null || (port.runsBefore ? !port.runsBefore(nodeId) : false);
    const reference = `${step} › ${segment.path.join(" › ")}`;
    return {
      step,
      field,
      title: broken
        ? intl.formatMessage(messages.fieldReferenceUnavailable, { reference })
        : reference,
      nodeId,
      broken,
    };
  };

  return (
    <Box display="grid" spacing="1u">
      <Row spacing="1u" alignY="center" width="auto">
        <PortMark type={port.type} filled={port.source !== undefined} />
        <Label
          id={labelId}
          optional={optional}
          onClick={port.source || !editable ? undefined : () => editorRef.current?.focus()}
        >
          {label}
        </Label>
        <Text tagName="span" size="xsmall" tone="subtle">
          {port.type}
        </Text>
      </Row>
      {port.source ? (
        <div
          data-slot="bound-source"
          className="flex min-h-9 items-center gap-2 rounded-lg border border-primary-border bg-primary-muted ps-3 pe-1 text-sm"
          onMouseEnter={() => point(port.source?.nodeId)}
          onMouseLeave={() => point(null)}
        >
          <PlugIcon className="size-4 shrink-0 text-primary" aria-hidden />
          <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
            <Text tagName="span" weight="medium" size="inherit">
              {port.source.label}
            </Text>
            {port.source.detail ? (
              <Text tagName="span" tone="subtle" size="inherit">
                {" "}
                › {port.source.detail}
              </Text>
            ) : null}
          </Text>
          {port.source.onRemove ? (
            <Button type="button" variant="ghost" size="xs" onClick={port.source.onRemove}>
              {port.source.removeLabel}
            </Button>
          ) : null}
        </div>
      ) : !editable ? (
        <p
          data-slot="bound-unwired"
          className="rounded-lg border border-dashed border-border px-3 py-2 text-sm text-muted-foreground"
        >
          <FormattedMessage {...messages.connectOnCanvas} />
        </p>
      ) : (
        <Box position="relative">
          <WorkflowTemplateEditor
            ref={editorRef}
            id={id}
            labelId={labelId}
            value={value}
            onChange={onChange}
            placeholder={placeholder}
            invalid={invalid}
            multiline={multiline}
            autoFocus={autoFocus}
            fields={canInsert ? port.fields : []}
            stepTitle={port.stepTitle}
            describeReference={describeReference}
            onPoint={port.onPoint}
            renderField={(field) => <FieldOption field={field} />}
            emptyLabel={intl.formatMessage(messages.insertFieldEmpty)}
            className={cn(canInsert && (canInsertList ? "pe-16" : "pe-9"))}
          />
          {}
          <div className="absolute end-1.5 top-1.5 flex gap-0.5">
            {canInsertList ? (
              <WorkflowInsertListButton
                label={label}
                lists={lists}
                stepTitle={port.stepTitle}
                onPoint={port.onPoint}
                onInsert={(list, itemField) =>
                  editorRef.current?.insertTemplate(listBlockTemplate(list, itemField))
                }
              />
            ) : null}
            {canInsert ? (
              <Popover
                open={menuOpen}
                onOpenChange={(open) => {
                  setMenuOpen(open);
                  if (!open) setSearch("");
                }}
              >
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <PopoverTrigger
                        render={
                          <Button
                            type="button"
                            variant="quiet"
                            size="icon-xs"
                            aria-label={intl.formatMessage(messages.insertField, { label })}
                          />
                        }
                      />
                    }
                  >
                    <BracketsCurlyIcon />
                  </TooltipTrigger>
                  <TooltipContent>{intl.formatMessage(messages.insertFieldTitle)}</TooltipContent>
                </Tooltip>
                <PopoverContent align="end" width="lg" padding="0" sideOffset={4}>
                  <Command filter={false} query={search} onQueryChange={setSearch}>
                    <CommandInput placeholder={intl.formatMessage(messages.insertFieldSearch)} />
                    <CommandList>
                      {groups.map((group) => (
                        <CommandGroup key={group.nodeId} heading={group.title}>
                          {group.fields.map((field) => (
                            <CommandItem
                              key={`${field.nodeId}.${field.path}`}
                              value={`${field.nodeId}.${field.path}`}
                              onSelect={() => insert(field)}
                              onMouseEnter={() => point(field.nodeId)}
                              onMouseLeave={() => point(null)}
                            >
                              <FieldOption field={field} />
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      ))}
                    </CommandList>
                    <CommandEmpty>
                      <FormattedMessage {...messages.insertFieldEmpty} />
                    </CommandEmpty>
                  </Command>
                </PopoverContent>
              </Popover>
            ) : null}
          </div>
        </Box>
      )}
      {description ? (
        <Text size="xsmall" tone="subtle">
          {description}
        </Text>
      ) : null}
    </Box>
  );
}
