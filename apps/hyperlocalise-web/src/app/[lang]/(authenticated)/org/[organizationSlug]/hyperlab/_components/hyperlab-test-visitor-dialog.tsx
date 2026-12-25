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
import { useState } from "react";
import { PlusIcon, UserFocusIcon, XIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, TypographyP } from "@/components/ui/typography";

import {
  readHyperlabJson,
  useHyperlabClient,
  type HyperlabAudience,
  type HyperlabVisitorResult,
} from "./hyperlab-api";
import { criterionAttributeNames } from "@/packages/hyperlab/building-audiences/audience-criterion";
import { hyperlabMessages as sharedMessages } from "./hyperlab.messages";
import { hyperlabExperimentMessages as messages } from "./hyperlab-experiment.messages";
import { useHyperlabAudiencesQuery } from "./hyperlab-queries";
import { HyperlabLoadError } from "./hyperlab-ui";

const DELIVERY_MESSAGES: Record<
  Exclude<HyperlabVisitorResult["delivery"], "running">,
  MessageDescriptor
> = {
  draft: messages.deliveryDraft,
  scheduled: messages.deliveryScheduled,
  ended: messages.deliveryEnded,
  archived: messages.deliveryArchived,
};

type Detail = { id: number; name: string; value: string };

function attributeNames(audiences: readonly HyperlabAudience[], audienceIds: readonly string[]) {
  return [
    ...new Set(
      audiences
        .filter((audience) => audienceIds.includes(audience.id))
        .flatMap((audience) => criterionAttributeNames(audience.criterion)),
    ),
  ];
}

export function HyperlabTestVisitorDialog({
  organizationSlug,
  experimentId,
  audienceIds,
}: {
  organizationSlug: string;
  experimentId: string;
  /** Audiences the experiment uses, to ask for the details their rules read. */
  audienceIds: readonly string[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button type="button" variant="secondary" />}>
        <UserFocusIcon data-icon="inline-start" />
        <FormattedMessage {...messages.testVisitor} />
      </DialogTrigger>
      <DialogContent size="lg" scroll="content">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.testTitle} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.testBody} />
          </DialogDescription>
        </DialogHeader>
        <VisitorForm
          organizationSlug={organizationSlug}
          experimentId={experimentId}
          audienceIds={audienceIds}
        />
      </DialogContent>
    </Dialog>
  );
}

function VisitorForm({
  organizationSlug,
  experimentId,
  audienceIds,
}: {
  organizationSlug: string;
  experimentId: string;
  audienceIds: readonly string[];
}) {
  const intl = useIntl();
  const client = useHyperlabClient();
  const audiences = useHyperlabAudiencesQuery(organizationSlug).data ?? [];
  const [visitorId, setVisitorId] = useState("");
  const [locale, setLocale] = useState("");
  // Null until edited, so the audience's own details still appear when it loads after opening.
  const [edited, setEdited] = useState<Detail[] | null>(null);
  const details =
    edited ??
    attributeNames(audiences, audienceIds).map((name, index) => ({ id: index, name, value: "" }));

  const check = useMutation({
    mutationFn: async () => {
      const attributes = Object.fromEntries(
        details
          .filter((detail) => detail.name.trim() && detail.value.trim())
          .map((detail) => [detail.name.trim(), detail.value.trim()]),
      );
      const response = await client.experiments[":experimentId"]["test-visitor"].$post({
        param: { organizationSlug, experimentId },
        json: {
          targetingKey: visitorId.trim(),
          attributes,
          ...(locale.trim() ? { locale: locale.trim() } : {}),
        },
      });
      const body = await readHyperlabJson<{ result: HyperlabVisitorResult }>(
        response,
        intl.formatMessage(sharedMessages.loadError),
      );
      // The language is kept with its answer: the field can change after.
      return { result: body.result, locale: locale.trim() };
    },
  });

  function patchDetail(id: number, patch: Partial<Detail>) {
    setEdited(details.map((detail) => (detail.id === id ? { ...detail, ...patch } : detail)));
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        check.mutate();
      }}
    >
      <Field>
        <FieldLabel htmlFor="hyperlab-visitor-id">
          <FormattedMessage {...messages.visitorIdLabel} />
        </FieldLabel>
        <Input
          id="hyperlab-visitor-id"
          value={visitorId}
          maxLength={255}
          onChange={(event) => setVisitorId(event.target.value)}
          autoComplete="off"
          required
        />
        <FieldDescription>
          <FormattedMessage {...messages.visitorIdHint} />
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="hyperlab-visitor-locale">
          <FormattedMessage {...messages.visitorLocaleLabel} />
        </FieldLabel>
        <Input
          id="hyperlab-visitor-locale"
          value={locale}
          maxLength={64}
          onChange={(event) => setLocale(event.target.value)}
          autoComplete="off"
        />
        <FieldDescription>
          <FormattedMessage {...messages.visitorLocaleHint} />
        </FieldDescription>
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">
          <FormattedMessage {...messages.visitorDetailsLabel} />
        </legend>
        {details.map((detail) => (
          <Row key={detail.id} spacing="1u" alignY="center" width="auto">
            <Input
              value={detail.name}
              onChange={(event) => patchDetail(detail.id, { name: event.target.value })}
              aria-label={intl.formatMessage(messages.visitorDetailName)}
              // oxlint-disable-next-line hyperlocalise/no-hard-coded-text -- An attribute name, as experiments use it.
              placeholder="country"
            />
            <Input
              value={detail.value}
              onChange={(event) => patchDetail(detail.id, { value: event.target.value })}
              aria-label={intl.formatMessage(messages.visitorDetailValue, { name: detail.name })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setEdited(details.filter((item) => item.id !== detail.id))}
              aria-label={intl.formatMessage(messages.removeDetail, { name: detail.name })}
            >
              <XIcon aria-hidden />
            </Button>
          </Row>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          width="content"
          onClick={() =>
            setEdited([
              ...details,
              { id: Math.max(-1, ...details.map((detail) => detail.id)) + 1, name: "", value: "" },
            ])
          }
        >
          <PlusIcon data-icon="inline-start" />
          <FormattedMessage {...messages.addDetail} />
        </Button>
      </fieldset>
      {check.isError ? <HyperlabLoadError size="compact" error={check.error} /> : null}
      {check.data ? <VisitorResult {...check.data} /> : null}
      <DialogFooter>
        <Button type="submit" pending={check.isPending} disabled={!visitorId.trim()}>
          <FormattedMessage {...messages.runTest} />
        </Button>
      </DialogFooter>
    </form>
  );
}

function VisitorResult({ result, locale }: { result: HyperlabVisitorResult; locale: string }) {
  const isRunning = result.delivery === "running";
  return (
    <Alert announce="polite" data-testid="visitor-result">
      <AlertTitle>
        {result.outcome === "matched" ? (
          <FormattedMessage
            {...(isRunning ? messages.resultMatched : messages.resultWouldMatch)}
            values={{ variant: result.variant?.key ?? "" }}
          />
        ) : (
          <FormattedMessage
            {...(result.outcome === "outside_audience"
              ? messages.resultOutsideAudience
              : messages.resultOutsideTraffic)}
          />
        )}
      </AlertTitle>
      <AlertDescription spacing="1u">
        {result.outcome === "matched" ? null : (
          <FormattedMessage
            {...(result.outcome === "outside_audience"
              ? messages.resultOutsideAudienceBody
              : messages.resultOutsideTrafficBody)}
          />
        )}
        {result.delivery === "running" ? null : (
          <Text tagName="span" size="inherit">
            <FormattedMessage {...DELIVERY_MESSAGES[result.delivery]} />
          </Text>
        )}
        {result.pack ? <PackResult pack={result.pack} locale={locale} /> : null}
        {result.flags.length > 0 ? (
          <List spacing="0.5u">
            {result.flags.map((flag) => (
              <Box tagName="li" key={flag.key}>
                <code className="text-xs break-all">
                  {flag.key}: {JSON.stringify(flag.value)}
                </code>
                {flag.answeredBy ? (
                  <TypographyP size="xsmall" tone="critical">
                    <FormattedMessage
                      {...messages.answeredBy}
                      values={{ experiment: flag.answeredBy.name }}
                    />
                  </TypographyP>
                ) : null}
              </Box>
            ))}
          </List>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

function PackResult({
  pack,
  locale,
}: {
  pack: NonNullable<HyperlabVisitorResult["pack"]>;
  locale: string;
}) {
  const statusMessages: Record<typeof pack.status, MessageDescriptor> = {
    served: pack.locale ? messages.packServed : messages.packServedNoLocale,
    locale_missing: messages.packLocaleMissing,
    unpublished: messages.packFallbackUnpublished,
    revoked: messages.packFallbackRevoked,
    flag_off: messages.packFlagOff,
  };
  return (
    <>
      <Text tagName="span" size="inherit">
        <FormattedMessage
          {...statusMessages[pack.status]}
          values={{
            distribution: pack.name,
            sequence: pack.sequence ?? 0,
            locale: pack.locale ?? locale,
          }}
        />
      </Text>
      {pack.status === "served" && pack.baseUrl ? (
        <Text tagName="span" breakBehavior="all" size="inherit">
          <FormattedMessage {...messages.packLocation} values={{ url: pack.baseUrl }} />
        </Text>
      ) : null}
    </>
  );
}
