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
  CaretDownIcon,
  CaretUpIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import type { MouseEvent } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { SettingsPageBody } from "@/packages/workspace/browsing-settings/settings-layout";

import type { CustomField } from "./custom-field";
import { definingFieldsMessages as messages } from "./defining-fields.messages";
import { fieldTypes } from "./field-type";
import { useFieldDialogs, type CustomFieldActions } from "./use-field-dialogs";
import { useMovedRows } from "./use-moved-rows";

/** The choices named under a field. The dialog has the rest. */
const NAMED_CHOICES = 6;

const NO_FIELDS: readonly CustomField[] = [];
const NEW_FIELD_USED_ON = ["job"] as const;
const fieldKey = (field: CustomField) => field.id;

/** The workspace's own fields for jobs and projects: add, change, order and delete them. */
export function CustomFieldsPageView({
  fields,
  isPending,
  loadError,
  canManage,
  actions,
  onRetry,
}: {
  fields: readonly CustomField[] | undefined;
  isPending: boolean;
  /** Why the fields did not load, or null. */
  loadError: string | null;
  canManage: boolean;
  actions: CustomFieldActions & {
    /** Puts the fields in this order. */
    reorder: (fieldIds: string[]) => Promise<void>;
  };
  onRetry: () => void;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const listFailure = useFailureNotice();
  const removed = useRemovedRow(fields ?? NO_FIELDS, fieldKey);
  const movedRows = useMovedRows(removed.rows.map(fieldKey).join());
  const dialogs = useFieldDialogs({
    fields: fields ?? NO_FIELDS,
    usedOn: NEW_FIELD_USED_ON,
    actions,
    onSaved: (saved, isNew) =>
      done.show(
        intl.formatMessage(isNew ? doneMarkMessages.added : doneMarkMessages.saved),
        saved.id,
      ),
    onRemoved: (field) => removed.remove(field, intl.formatMessage(doneMarkMessages.removed)),
  });
  const reorder = useAction({
    onStart: listFailure.clear,
    run: actions.reorder,
    onFail: (_input, error) => {
      // The app puts the old order back, so the rows go back the way they came.
      movedRows.beforeMove();
      listFailure.show(intl.formatMessage(messages.orderFailed), error);
    },
  });
  const ids = (fields ?? NO_FIELDS).map(fieldKey);
  const move = (field: CustomField, by: -1 | 1, event: MouseEvent) => {
    // A press of a key has no click count. Its result shows at once.
    if (event.detail > 0) {
      movedRows.beforeMove();
    }
    const others = ids.filter((id) => id !== field.id);
    reorder.start(others.toSpliced(ids.indexOf(field.id) + by, 0, field.id));
  };

  return (
    <SettingsPageBody data-testid="page-custom-fields">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.pageTitle} />}
        description={<FormattedMessage {...messages.pageDescription} />}
        actions={
          canManage && fields ? (
            <Button type="button" onClick={dialogs.add}>
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.addField} />
            </Button>
          ) : null
        }
      />
      {isPending ? (
        <Box display="flex" alignX="center" paddingY="5u">
          <Spinner />
        </Box>
      ) : loadError !== null ? (
        <LoadError title={loadError} onRetry={onRetry} />
      ) : removed.rows.length === 0 ? (
        <Empty frame="dashed">
          <EmptyHeader>
            <EmptyTitle>
              <FormattedMessage {...messages.emptyTitle} />
            </EmptyTitle>
            <EmptyDescription>
              <FormattedMessage {...(canManage ? messages.emptyManager : messages.emptyMember)} />
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <SettingsSection
          title={<FormattedMessage {...messages.sectionTitle} />}
          description={<FormattedMessage {...messages.sectionDescription} />}
        >
          {listFailure.notice}
          <Box role="list" ref={movedRows.ref}>
            {removed.rows.map((field) => {
              const removedMark = removed.markAt(field.id);
              return (
                <Box role="listitem" key={field.id}>
                  <SettingsItem
                    done={removedMark ?? done.markAt(field.id)}
                    label={<FieldName field={field} />}
                    description={
                      <Text tagName="span" size="inherit" tone="subtle" breakBehavior="anywhere">
                        <FieldSummary field={field} />
                      </Text>
                    }
                    // Under the name on a phone, where four buttons leave no room beside it.
                    control="select"
                  >
                    {canManage && !removedMark ? (
                      <Row spacing="0" alignY="center" width="auto">
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={intl.formatMessage(messages.moveUp, { name: field.name })}
                          disabled={ids[0] === field.id}
                          focusableWhenDisabled
                          onClick={(event) => move(field, -1, event)}
                        >
                          <CaretUpIcon />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={intl.formatMessage(messages.moveDown, { name: field.name })}
                          disabled={ids.at(-1) === field.id}
                          focusableWhenDisabled
                          onClick={(event) => move(field, 1, event)}
                        >
                          <CaretDownIcon />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={intl.formatMessage(messages.editNamed, { name: field.name })}
                          onClick={() => dialogs.edit(field)}
                        >
                          <PencilSimpleIcon />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={intl.formatMessage(messages.deleteNamed, {
                            name: field.name,
                          })}
                          onClick={() => dialogs.askToDelete(field)}
                        >
                          <TrashIcon />
                        </Button>
                      </Row>
                    ) : null}
                  </SettingsItem>
                </Box>
              );
            })}
          </Box>
        </SettingsSection>
      )}
      {dialogs.element}
    </SettingsPageBody>
  );
}

function FieldName({ field }: { field: CustomField }) {
  const TypeIcon = fieldTypes[field.type].icon;
  return (
    <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0" wrap="wrap">
      <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
        <Text tagName="span" tone="subtle" flexSize="fixed">
          <TypeIcon aria-hidden className="size-4" />
        </Text>
        <Text tagName="span" size="inherit" breakBehavior="anywhere" dir="auto" lang="">
          {field.name}
        </Text>
      </Row>
      {field.required ? (
        <Badge variant="outline">
          <FormattedMessage {...messages.required} />
        </Badge>
      ) : null}
    </Row>
  );
}

function FieldSummary({ field }: { field: CustomField }) {
  const intl = useIntl();
  const onJobs = field.usedOn.includes("job");
  const onProjects = field.usedOn.includes("project");
  const named = field.options.slice(0, NAMED_CHOICES).map((option) => option.value);
  const more = field.options.length - named.length;
  return [
    intl.formatMessage(fieldTypes[field.type].label),
    intl.formatMessage(
      onJobs && onProjects ? messages.jobsAndProjects : onJobs ? messages.jobs : messages.projects,
    ),
    ...(named.length > 0
      ? [
          intl.formatList(
            more > 0
              ? [...named, intl.formatMessage(messages.moreChoices, { count: more })]
              : named,
            { type: "unit" },
          ),
        ]
      : []),
  ].join(" · ");
}
