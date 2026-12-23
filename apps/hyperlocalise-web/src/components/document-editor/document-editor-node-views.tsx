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
import {
  BracketsAngleIcon,
  InfoIcon,
  LightbulbIcon,
  LockSimpleIcon,
  MegaphoneSimpleIcon,
  PencilSimpleIcon,
  WarningIcon,
  WarningOctagonIcon,
  type Icon,
} from "@phosphor-icons/react";
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from "@tiptap/react";
import { createElement, useState, type ReactElement } from "react";
import { useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/primitives/cn";

import {
  DocumentCallout,
  DOCUMENT_CALLOUT_KINDS,
  type DocumentCalloutKind,
} from "./document-editor-callout";
import { MdxComponent, MdxInline, MdxRaw } from "./document-editor-mdx";
import { readJsxStringProps, writeJsxStringProp } from "./document-editor-mdx-syntax";
import { documentEditorMessages as messages } from "./document-editor.messages";

const CALLOUT_STYLES: Record<
  DocumentCalloutKind,
  { icon: Icon; label: MessageDescriptor; className: string; iconClassName: string }
> = {
  note: {
    icon: InfoIcon,
    label: messages.calloutNote,
    className: "border-info-border bg-info-muted",
    iconClassName: "text-info",
  },
  tip: {
    icon: LightbulbIcon,
    label: messages.calloutTip,
    className: "border-success-border bg-success-muted",
    iconClassName: "text-success",
  },
  important: {
    icon: MegaphoneSimpleIcon,
    label: messages.calloutImportant,
    className: "border-category-2-border bg-category-2-muted",
    iconClassName: "text-category-2",
  },
  warning: {
    icon: WarningIcon,
    label: messages.calloutWarning,
    className: "border-warning-border bg-warning-muted",
    iconClassName: "text-warning",
  },
  caution: {
    icon: WarningOctagonIcon,
    label: messages.calloutCaution,
    className: "border-destructive-border bg-destructive-muted",
    iconClassName: "text-destructive",
  },
};

function calloutStyle(kind: unknown) {
  return CALLOUT_STYLES[
    (DOCUMENT_CALLOUT_KINDS as readonly unknown[]).includes(kind)
      ? (kind as DocumentCalloutKind)
      : "note"
  ];
}

function CalloutView({ node, editor, updateAttributes }: NodeViewProps) {
  const intl = useIntl();
  const style = calloutStyle(node.attrs.kind);
  const icon = createElement(style.icon, {
    className: cn("size-4", style.iconClassName),
    weight: "fill",
  });
  const intercomColors =
    typeof node.attrs.backgroundColor === "string" && node.attrs.backgroundColor
      ? {
          backgroundColor: node.attrs.backgroundColor,
          borderColor:
            typeof node.attrs.borderColor === "string" ? node.attrs.borderColor : undefined,
        }
      : undefined;
  return (
    <NodeViewWrapper
      as="aside"
      data-callout={node.attrs.kind}
      data-background-color={node.attrs.backgroundColor || undefined}
      data-border-color={node.attrs.borderColor || undefined}
      className={cn(
        "my-4 flex gap-3 rounded-xl border px-4 py-3",
        !intercomColors && style.className,
      )}
      style={intercomColors}
    >
      <Box contentEditable={false} paddingTop="0.5u">
        {editor.isEditable ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={intl.formatMessage(style.label)}
                  className="size-5 rounded-md hover:bg-foreground/5"
                />
              }
            >
              {icon}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {DOCUMENT_CALLOUT_KINDS.map((kind) => (
                <DropdownMenuItem key={kind} onClick={() => updateAttributes({ kind })}>
                  {createElement(CALLOUT_STYLES[kind].icon, {
                    className: cn("size-4", CALLOUT_STYLES[kind].iconClassName),
                    weight: "fill",
                  })}
                  {intl.formatMessage(CALLOUT_STYLES[kind].label)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          icon
        )}
      </Box>
      <NodeViewContent className="min-w-0 flex-1 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0" />
    </NodeViewWrapper>
  );
}

function MdxSourcePopover({
  value,
  onApply,
  trigger,
}: {
  value: string;
  onApply: (value: string) => void;
  trigger: ReactElement;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setDraft(value);
      }}
    >
      <PopoverTrigger render={trigger} />
      <PopoverContent align="start" width="2xl">
        <PopoverTitle className="text-sm">
          {intl.formatMessage(messages.mdxEditSource)}
        </PopoverTitle>
        <Textarea
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          font="mono"
          className="min-h-32"
          aria-label={intl.formatMessage(messages.mdxEditSource)}
        />
        <Row spacing="1u" alignX="end" width="auto">
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
            {intl.formatMessage(messages.cancel)}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              onApply(draft);
              setOpen(false);
            }}
          >
            {intl.formatMessage(messages.mdxSave)}
          </Button>
        </Row>
      </PopoverContent>
    </Popover>
  );
}

function MdxRawView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const intl = useIntl();
  const value = String(node.attrs.value ?? "");
  return (
    <NodeViewWrapper
      className={cn(
        "group/mdx-raw my-3 rounded-lg border border-dashed border-border bg-muted-faint px-3 py-2",
        selected && "ring-2 ring-ring/40",
      )}
    >
      <Row contentEditable={false} spacing="1u" alignY="start" width="auto">
        <LockSimpleIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <pre className="min-w-0 flex-1 overflow-x-auto font-mono text-xs leading-5 whitespace-pre-wrap text-muted-foreground">
          {value}
        </pre>
        {editor.isEditable ? (
          <MdxSourcePopover
            value={value}
            onApply={(next) => updateAttributes({ value: next })}
            trigger={
              <Button
                size="icon-xs"
                variant="ghost"
                className="opacity-0 group-hover/mdx-raw:opacity-100 focus-visible:opacity-100"
                aria-label={intl.formatMessage(messages.mdxEditSource)}
              >
                <PencilSimpleIcon />
              </Button>
            }
          />
        ) : null}
      </Row>
      <VisuallyHidden>{intl.formatMessage(messages.mdxLocked)}</VisuallyHidden>
    </NodeViewWrapper>
  );
}

function MdxComponentView({ node, editor, updateAttributes }: NodeViewProps) {
  const intl = useIntl();
  const openTag = String(node.attrs.openTag ?? "");
  const props = readJsxStringProps(openTag);
  return (
    <NodeViewWrapper
      data-mdx-component={node.attrs.name}
      className="group/mdx my-4 rounded-xl border border-border bg-card shadow-resting"
    >
      <Box
        contentEditable={false}
        display="flex"
        alignY="center"
        spacing="1u"
        border="bottom"
        borderTone="faint"
        paddingX="1.5u"
        paddingY="0.75u"
      >
        <BracketsAngleIcon className="size-3.5 text-muted-foreground" aria-hidden />
        <Text tagName="span" font="mono" size="xsmall" weight="medium" tone="subtle">
          {node.attrs.name}
        </Text>
        {props.length > 0 ? (
          <Text tagName="span" lineClamp={1} size="xsmall" tone="subtlest">
            {props.map((prop) => prop.value).join(" · ")}
          </Text>
        ) : null}
        <div className="ms-auto">
          <Popover>
            <PopoverTrigger render={<Button size="xs" variant="quiet" />}>
              {intl.formatMessage(messages.mdxProperties)}
            </PopoverTrigger>
            <PopoverContent align="end" width="lg">
              <PopoverTitle className="text-sm">{`<${node.attrs.name}>`}</PopoverTitle>
              {props.length === 0 ? (
                <Text size="small" tone="subtle">
                  {intl.formatMessage(messages.mdxNoProperties)}
                </Text>
              ) : (
                props.map((prop) => (
                  <label key={prop.name} className="flex flex-col gap-1">
                    <Text tagName="span" font="mono" size="xsmall" tone="subtle">
                      {prop.name}
                    </Text>
                    <Input
                      defaultValue={prop.value}
                      disabled={!editor.isEditable}
                      onBlur={(event) => {
                        const value = event.currentTarget.value;
                        if (value !== prop.value) {
                          updateAttributes({
                            openTag: writeJsxStringProp(openTag, prop.name, value),
                          });
                        }
                      }}
                    />
                  </label>
                ))
              )}
            </PopoverContent>
          </Popover>
        </div>
      </Box>
      <NodeViewContent className="px-4 py-1 [&>*:first-child]:mt-2 [&>*:last-child]:mb-2" />
    </NodeViewWrapper>
  );
}

function MdxInlineView({ node, editor, updateAttributes }: NodeViewProps) {
  const value = String(node.attrs.value ?? "");
  const chip = (
    <code className="mx-0.5 inline-block max-w-[18rem] truncate rounded-md border border-dashed border-border bg-muted-faint px-1.5 align-baseline font-mono text-[0.8em] text-muted-foreground">
      {value}
    </code>
  );
  return (
    <NodeViewWrapper as="span" contentEditable={false}>
      {editor.isEditable ? (
        <MdxSourcePopover
          value={value}
          onApply={(next) => updateAttributes({ value: next })}
          trigger={chip}
        />
      ) : (
        chip
      )}
    </NodeViewWrapper>
  );
}

export const DocumentCalloutWithView = DocumentCallout.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CalloutView);
  },
});

export const MdxRawWithView = MdxRaw.extend({
  addNodeView() {
    return ReactNodeViewRenderer(MdxRawView);
  },
});

export const MdxComponentWithView = MdxComponent.extend({
  addNodeView() {
    return ReactNodeViewRenderer(MdxComponentView);
  },
});

export const MdxInlineWithView = MdxInline.extend({
  addNodeView() {
    return ReactNodeViewRenderer(MdxInlineView, { as: "span" });
  },
});
