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
import { PencilSimpleIcon } from "@phosphor-icons/react";
import { useState, type ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text, Title } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import {
  isEmptyValue,
  type CustomField,
  type CustomFieldTarget,
  type CustomFieldValues,
} from "@/packages/custom-fields/defining-fields/custom-field";

import {
  changedValues,
  draftFromValues,
  draftIsReady,
  valuesFromDraft,
  type FieldDraft,
} from "./field-draft";
import { FieldRows } from "./field-rows";
import { FieldValue } from "./field-value";
import { fillingInFieldsMessages as messages } from "./filling-in-fields.messages";

/** The workspace's own fields of one job or project, with one form to fill them in together. */
export function CustomFieldsCard({
  target,
  fields,
  values,
  canEdit,
  setUpLink,
  onSave,
}: {
  target: CustomFieldTarget;
  /** The fields used on it, in their order. */
  fields: readonly CustomField[];
  values: CustomFieldValues;
  canEdit: boolean;
  /** An empty link to where fields are set up, for people who may. */
  setUpLink?: ReactElement;
  /** Saves what changed. The message of an error is the reason to show. */
  onSave: (values: CustomFieldValues) => Promise<unknown>;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<FieldDraft>({});
  const [startValues, setStartValues] = useState(values);
  const [tried, setTried] = useState(0);
  const failure = useFailureNotice();
  const done = useDoneMark();
  const save = useAction({
    onStart: failure.clear,
    run: onSave,
    onDone: () => {
      setOpen(false);
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });
  const missing = fields.filter((field) => field.required && isEmptyValue(values[field.id]));
  if (fields.length === 0) return null;

  const edit = () => {
    failure.clear();
    setStartValues(values);
    setDraft(draftFromValues(fields, values, intl));
    setTried(0);
    setOpen(true);
  };
  const submit = () => {
    setTried((count) => count + 1);
    if (!draftIsReady(fields, draft, intl)) return;
    const changed = changedValues(fields, startValues, valuesFromDraft(fields, draft, intl));
    if (Object.keys(changed).length === 0) setOpen(false);
    else save.start(changed);
  };

  return (
    <Box
      tagName="section"
      display="flex"
      flexDirection="column"
      spacing="2u"
      borderRadius="medium"
      border="standard"
      background="surface"
      padding="2u"
    >
      <Row spacing="1.5u" spacingY="0.5u" alignY="center" wrap="wrap" constrainChildren={false}>
        <Title tagName="h2" typographyRole="card-title">
          <FormattedMessage
            {...(target === "job" ? messages.jobDetails : messages.projectDetails)}
          />
        </Title>
        {canEdit && missing.length > 0 ? (
          <StatusBadge status="problem">
            {missing.length === 1 ? (
              <FormattedMessage {...messages.oneMissing} values={{ name: missing[0]!.name }} />
            ) : (
              <FormattedMessage {...messages.severalMissing} values={{ count: missing.length }} />
            )}
          </StatusBadge>
        ) : null}
        {done.markAt()}
        {canEdit ? (
          <Row spacing="0.5u" alignY="center" width="auto" pushToEnd>
            {setUpLink ? (
              <Button size="sm" variant="quiet" render={setUpLink}>
                <FormattedMessage {...messages.setUpFields} />
              </Button>
            ) : null}
            <Button type="button" size="sm" variant="outline" onClick={edit}>
              <PencilSimpleIcon data-icon="inline-start" />
              <FormattedMessage {...messages.edit} />
            </Button>
          </Row>
        ) : null}
      </Row>
      <DescriptionList layout="stacked" columns={4}>
        {fields.map((field) => (
          <DescriptionItem key={field.id} label={<FieldLabel name={field.name} />}>
            <FieldValue field={field} value={values[field.id]} />
          </DescriptionItem>
        ))}
      </DescriptionList>
      <FormDialog
        open={open}
        onOpenChange={(next) => {
          if (!save.isPending) setOpen(next);
        }}
        title={
          <FormattedMessage {...(target === "job" ? messages.editJob : messages.editProject)} />
        }
        description={<FormattedMessage {...messages.editDescription} />}
        submitLabel={<FormattedMessage {...messages.save} />}
        pending={save.isPending}
        failure={failure.notice}
        onSubmit={submit}
      >
        <FieldRows
          fields={fields}
          draft={draft}
          tried={tried}
          disabled={save.isPending}
          onChange={setDraft}
        />
      </FormDialog>
    </Box>
  );
}

function FieldLabel({ name }: { name: string }) {
  return (
    <Text tagName="span" size="inherit" breakBehavior="anywhere" dir="auto" lang="">
      {name}
    </Text>
  );
}
