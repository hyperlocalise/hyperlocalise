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
import { useId, useState, type FormEvent } from "react";
import { LinkSimpleIcon, PencilSimpleIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { StatusPanelControl, StatusPanelRow } from "@/components/ui/status-panel";

import { isExternalHttpUrl, isHttpOrHttpsUrl } from "./issue-detail-utils";
import { issueExternalLinkRowMessages as messages } from "./issue-external-link-row.messages";
import { issuePropertyControlClassName } from "./issue-property-control";
import { IssuePanelLink } from "./issue-panel-link";

export type IssueExternalLink = { url: string; label: string | null };

/** People paste addresses without the scheme. */
function completeUrl(value: string) {
  const url = value.trim();
  return /^[a-z][a-z\d+.-]*:/i.test(url) ? url : `https://${url}`;
}

function LinkForm({
  link,
  onSave,
}: {
  link: IssueExternalLink | null;
  onSave: (link: IssueExternalLink | null) => void;
}) {
  const urlId = useId();
  const labelId = useId();
  const errorId = useId();
  const intl = useIntl();
  const [url, setUrl] = useState(link?.url ?? "");
  const [label, setLabel] = useState(link?.label ?? "");
  const [invalid, setInvalid] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const nextUrl = completeUrl(url);
    if (!url.trim() || !isHttpOrHttpsUrl(nextUrl)) {
      setInvalid(true);
      return;
    }
    onSave({ url: nextUrl, label: label.trim() || null });
  };

  return (
    <form onSubmit={submit} noValidate>
      <Rows spacing="1.5u">
        <Field data-invalid={invalid || undefined}>
          <FieldLabel htmlFor={urlId}>
            <FormattedMessage {...messages.url} />
          </FieldLabel>
          <Input
            id={urlId}
            type="url"
            size="sm"
            autoFocus
            value={url}
            placeholder={intl.formatMessage(messages.urlPlaceholder)}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? errorId : undefined}
            onChange={(event) => {
              setUrl(event.target.value);
              setInvalid(false);
            }}
          />
          {invalid ? (
            <FieldError id={errorId}>
              <FormattedMessage {...messages.urlInvalid} />
            </FieldError>
          ) : null}
        </Field>
        <Field>
          <FieldLabel htmlFor={labelId}>
            <FormattedMessage {...messages.label} />
          </FieldLabel>
          <Input
            id={labelId}
            size="sm"
            value={label}
            placeholder={intl.formatMessage(messages.labelPlaceholder)}
            onChange={(event) => setLabel(event.target.value)}
          />
        </Field>
        <Row spacing="1u" alignX="end">
          {link ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => onSave(null)}>
              <FormattedMessage {...messages.remove} />
            </Button>
          ) : null}
          <Button type="submit" size="sm">
            <FormattedMessage {...messages.save} />
          </Button>
        </Row>
      </Rows>
    </form>
  );
}

/** The page outside the workspace a query points to, such as a ticket or a design. */
export function IssueExternalLinkRow({
  link,
  canEdit,
  disabled,
  onChange,
}: {
  link: IssueExternalLink | null;
  canEdit: boolean;
  disabled: boolean;
  onChange: (link: IssueExternalLink | null) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  if (!link && !canEdit) return null;

  const form = (
    <PopoverContent align={link ? "end" : "start"} width="md" padding="2u" sideOffset={4}>
      <LinkForm
        link={link}
        onSave={(next) => {
          setOpen(false);
          onChange(next);
        }}
      />
    </PopoverContent>
  );

  if (!link) {
    return (
      <StatusPanelControl>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                tone="muted"
                disabled={disabled}
                className={issuePropertyControlClassName}
              />
            }
          >
            <Row tagName="span" spacing="1u" alignY="center" width="auto">
              <PlusIcon aria-hidden className="size-3.5" />
              <FormattedMessage {...messages.add} />
            </Row>
          </PopoverTrigger>
          {form}
        </Popover>
      </StatusPanelControl>
    );
  }

  return (
    <StatusPanelRow
      icon={<LinkSimpleIcon aria-hidden className="text-subtle-foreground" />}
      label={
        <IssuePanelLink href={link.url} newTab={isExternalHttpUrl(link.url)}>
          {link.label || <FormattedMessage {...messages.open} />}
        </IssuePanelLink>
      }
      action={
        canEdit ? (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="quiet"
                  size="icon-xs"
                  disabled={disabled}
                  aria-label={intl.formatMessage(messages.edit)}
                />
              }
            >
              <PencilSimpleIcon />
            </PopoverTrigger>
            {form}
          </Popover>
        ) : undefined
      }
    />
  );
}
