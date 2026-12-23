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
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Text, Title } from "@/components/ui/typography";
import type {
  CdnDestination,
  CdnDestinationCreateInput,
  CdnDestinationUpdateInput,
} from "@/lib/go-svc/go-svc-settings-api";

import {
  CredentialFields,
  DestinationFailure,
  DestinationTextField,
  Disclosure,
} from "./cdn-destination-fields";
import { cdnDestinationFormMessages as messages } from "./cdn-destination-form.messages";
import {
  changedInput,
  createInput,
  destinationErrors,
  draftFrom,
  EMPTY_CREDENTIALS,
  hasCredentials,
  isComplete,
  serverFieldErrors,
  type DestinationDraft,
  type FieldErrors,
  type StorageProvider,
} from "./cdn-destination-form-model";

type FormProps = {
  onClose: () => void;
} & (
  | {
      destination?: undefined;
      provider?: StorageProvider;
      /** The unfinished distribution this destination is for, when the form opens from Releases. */
      forDistribution?: string;
      /** Rejects with the server's refusal. The form stays open and keeps what was typed. */
      onSubmit: (input: CdnDestinationCreateInput) => Promise<void>;
      renderImpact?: undefined;
    }
  | {
      destination: CdnDestination;
      provider?: undefined;
      forDistribution?: undefined;
      onSubmit: (input: CdnDestinationUpdateInput) => Promise<void>;
      /** What the edit reaches, below the fields. */
      renderImpact?: (change: { publicBaseUrl: string; location: boolean }) => ReactNode;
    }
);

/** Adds or edits a saved S3 destination. Mount it when it opens, so it starts from saved values. */
export function CdnDestinationFormSheet(props: FormProps) {
  const { destination, forDistribution, onClose } = props;
  const isInline = forDistribution !== undefined;
  const intl = useIntl();
  const formId = useId();
  const [saved] = useState(() => draftFrom(destination ?? null, props.provider ?? "aws"));
  const [draft, setDraft] = useState(saved);
  const [isReplacingKeys, setIsReplacingKeys] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<unknown>(null);

  const patch = changedInput(saved, draft);
  const needsKeys = !destination || isReplacingKeys || hasCredentials(draft);
  const canSubmit =
    !isSubmitting &&
    isComplete(draft, { needsKeys }) &&
    (!destination || Object.keys(patch).length > 0);

  function update(next: Partial<DestinationDraft>) {
    setDraft((current) => ({ ...current, ...next }));
    setErrors((current) =>
      Object.fromEntries(Object.entries(current).filter(([field]) => !(field in next))),
    );
    setFailure(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    // This form can sit in another one's React tree.
    event.stopPropagation();
    if (!canSubmit) {
      return;
    }
    const found = destinationErrors(draft, { needsKeys });
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length > 0) {
      return;
    }
    setIsSubmitting(true);
    try {
      if (props.destination) {
        await props.onSubmit(patch);
      } else {
        await props.onSubmit(createInput(draft));
      }
    } catch (error) {
      const refused = serverFieldErrors(error);
      if (refused) {
        setErrors(refused);
      } else {
        setFailure(error);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const isCompatible = draft.provider === "compatible";
  const title = destination
    ? messages.editTitle
    : isInline
      ? messages.inlineTitle
      : isCompatible
        ? messages.addCompatibleTitle
        : messages.addAwsTitle;
  const submitLabel = destination
    ? messages.verifyAndSave
    : isInline
      ? messages.verifyAndSelect
      : messages.verifyAndConnect;

  const endpointFields = (
    <>
      <DestinationTextField
        label={isCompatible ? messages.endpointLabel : messages.endpointOptionalLabel}
        value={draft.endpoint}
        error={errors.endpoint}
        disabled={isSubmitting}
        inputMode="url"
        onChange={(endpoint) => update({ endpoint })}
      />
      <label className="flex items-start justify-between gap-4 text-sm">
        <span className="grid gap-0.5">
          <Text tagName="span" weight="medium" size="inherit">
            <FormattedMessage {...messages.pathStyleLabel} />
          </Text>
          <Text tagName="span" tone="subtle" size="inherit">
            <FormattedMessage {...messages.pathStyleHelp} />
          </Text>
        </span>
        <Switch
          checked={draft.usePathStyle}
          disabled={isSubmitting}
          aria-label={intl.formatMessage(messages.pathStyleLabel)}
          onCheckedChange={(usePathStyle) => update({ usePathStyle })}
        />
      </label>
    </>
  );

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !isSubmitting) {
          onClose();
        }
      }}
    >
      <SheetContent className="w-full gap-0 sm:max-w-[520px]">
        <SheetHeader className="border-b pe-14">
          <SheetTitle>
            <FormattedMessage {...title} />
          </SheetTitle>
          <SheetDescription className="break-words">
            {destination ? (
              <FormattedMessage {...messages.editDescription} />
            ) : isInline ? (
              <FormattedMessage
                {...messages.inlineDescription}
                values={{ name: forDistribution }}
              />
            ) : (
              <FormattedMessage {...messages.addDescription} />
            )}
          </SheetDescription>
        </SheetHeader>
        <ScrollArea overscroll="contain" className="min-h-0 flex-1">
          <form
            id={formId}
            noValidate
            className="grid content-start gap-4 p-6"
            onSubmit={(event) => void handleSubmit(event)}
          >
            {destination ? null : (
              <Field className="gap-1.5">
                <FieldLabel>
                  <FormattedMessage {...messages.providerLabel} />
                </FieldLabel>
                <Select
                  value={draft.provider}
                  disabled={isSubmitting}
                  onValueChange={(value) => {
                    if (value && value !== draft.provider) {
                      update({ provider: value, usePathStyle: value === "compatible" });
                    }
                  }}
                >
                  <SelectTrigger aria-label={intl.formatMessage(messages.providerLabel)}>
                    <SelectValue>
                      <FormattedMessage
                        {...(isCompatible ? messages.providerCompatible : messages.providerAws)}
                      />
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="aws">
                      <FormattedMessage {...messages.providerAws} />
                    </SelectItem>
                    <SelectItem value="compatible">
                      <FormattedMessage {...messages.providerCompatible} />
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            )}
            <DestinationTextField
              label={messages.nameLabel}
              value={draft.name}
              error={errors.name}
              disabled={isSubmitting}
              onChange={(name) => update({ name })}
            />
            <DestinationTextField
              label={messages.bucketLabel}
              value={draft.bucket}
              error={errors.bucket}
              disabled={isSubmitting}
              onChange={(bucket) => update({ bucket })}
            />
            <DestinationTextField
              label={messages.regionLabel}
              value={draft.region}
              error={errors.region}
              disabled={isSubmitting}
              onChange={(region) => update({ region })}
            />
            {isCompatible ? endpointFields : null}
            <DestinationTextField
              label={messages.publicBaseUrlLabel}
              help={messages.publicBaseUrlHelp}
              value={draft.publicBaseUrl}
              error={errors.publicBaseUrl}
              disabled={isSubmitting}
              inputMode="url"
              onChange={(publicBaseUrl) => update({ publicBaseUrl })}
            />
            {isCompatible ? null : (
              <Disclosure
                label={messages.advanced}
                defaultOpen={saved.endpoint !== "" || saved.usePathStyle}
              >
                {endpointFields}
              </Disclosure>
            )}

            <Box
              tagName="section"
              display="grid"
              spacing="2u"
              border="top"
              paddingTop="2u"
              aria-label={intl.formatMessage(messages.credentials)}
            >
              <Box display="grid" spacing="0.5u">
                <Title tagName="h3" size="xxsmall" weight="medium">
                  <FormattedMessage {...messages.credentials} />
                </Title>
                {needsKeys ? (
                  <Text size="small" tone="subtle">
                    <FormattedMessage {...messages.permissionsHelp} />
                  </Text>
                ) : null}
              </Box>
              {destination ? (
                <Row
                  spacing="1u"
                  alignX="spaceBetween"
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                  textSize="small"
                  width="auto"
                >
                  <span>
                    <FormattedMessage
                      {...messages.savedCredentials}
                      values={{ suffix: destination.maskedSecretSuffix }}
                    />
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isSubmitting}
                    onClick={() => {
                      setIsReplacingKeys(!isReplacingKeys);
                      update(EMPTY_CREDENTIALS);
                    }}
                  >
                    <FormattedMessage
                      {...(isReplacingKeys
                        ? messages.keepCredentials
                        : messages.replaceCredentials)}
                    />
                  </Button>
                </Row>
              ) : null}
              {needsKeys ? (
                <CredentialFields
                  draft={draft}
                  errors={errors}
                  disabled={isSubmitting}
                  onChange={update}
                />
              ) : null}
            </Box>

            {props.destination
              ? props.renderImpact?.({
                  publicBaseUrl: draft.publicBaseUrl.trim(),
                  location:
                    patch.bucket !== undefined ||
                    patch.region !== undefined ||
                    patch.endpoint !== undefined ||
                    patch.usePathStyle !== undefined,
                })
              : null}
            <Alert announce="static" intent="neutral">
              <AlertTitle>
                <FormattedMessage {...messages.verificationTitle} />
              </AlertTitle>
              <AlertDescription>
                <FormattedMessage {...messages.verificationHelp} />
              </AlertDescription>
            </Alert>
          </form>
        </ScrollArea>
        <SheetFooter className="border-t">
          {failure ? <DestinationFailure error={failure} /> : null}
          <Text size="small" tone="subtle" role="status">
            <FormattedMessage
              {...(isSubmitting
                ? isInline
                  ? messages.testingDraft
                  : messages.testing
                : isInline
                  ? messages.returnAfterSaving
                  : messages.shared)}
            />
          </Text>
          <Row spacing="1u" alignX="end" wrap="wrap" constrainChildren={false} width="auto">
            <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button
              type="submit"
              form={formId}
              pending={isSubmitting}
              pendingLabel={<FormattedMessage {...messages.verifying} />}
              disabled={!canSubmit}
            >
              <FormattedMessage {...(failure ? messages.retry : submitLabel)} />
            </Button>
          </Row>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
