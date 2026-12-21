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
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type {
  CdnDestination,
  CdnDestinationCreateInput,
  CdnDestinationUpdateInput,
} from "@/lib/go-svc/go-svc-settings-api";

import { cdnDestinationsPageContentMessages as messages } from "./cdn-destinations-page-content.messages";

const DEFAULT_REGION = "us-east-1";
/** The API's limit; shorter keys are refused before the bucket is checked. */
const MIN_KEY_LENGTH = 16;

type Draft = {
  name: string;
  bucket: string;
  region: string;
  endpoint: string;
  publicBaseUrl: string;
  usePathStyle: boolean;
  accessKeyId: string;
  secretAccessKey: string;
};

const TEXT_FIELDS = [
  { field: "name", label: messages.nameLabel, id: "cdn-destination-name" },
  { field: "bucket", label: messages.bucketLabel, id: "cdn-destination-bucket" },
  { field: "region", label: messages.regionLabel, id: "cdn-destination-region" },
  { field: "endpoint", label: messages.endpointLabel, id: "cdn-destination-endpoint" },
  { field: "publicBaseUrl", label: messages.publicBaseUrlLabel, id: "cdn-destination-public-url" },
] as const satisfies readonly {
  field: keyof Draft;
  label: MessageDescriptor;
  id: string;
}[];

function draftFrom(destination: CdnDestination | null): Draft {
  return {
    name: destination?.name ?? "",
    bucket: destination?.bucket ?? "",
    region: destination?.region ?? DEFAULT_REGION,
    endpoint: destination?.endpoint ?? "",
    publicBaseUrl: destination?.publicBaseUrl ?? "",
    usePathStyle: destination?.usePathStyle ?? false,
    accessKeyId: "",
    secretAccessKey: "",
  };
}

function createInput(draft: Draft): CdnDestinationCreateInput {
  return {
    name: draft.name,
    bucket: draft.bucket,
    region: draft.region,
    endpoint: draft.endpoint.trim() || null,
    publicBaseUrl: draft.publicBaseUrl,
    usePathStyle: draft.usePathStyle,
    accessKeyId: draft.accessKeyId,
    secretAccessKey: draft.secretAccessKey,
  };
}

/** Only what changed, so an edit never writes back a value someone else has replaced. */
function changedInput(saved: Draft, draft: Draft): CdnDestinationUpdateInput {
  const next = createInput(draft);
  const patch: CdnDestinationUpdateInput = {};
  if (draft.name.trim() !== saved.name) patch.name = next.name;
  if (draft.bucket.trim() !== saved.bucket) patch.bucket = next.bucket;
  if (draft.region.trim() !== saved.region) patch.region = next.region;
  if (draft.endpoint.trim() !== saved.endpoint) patch.endpoint = next.endpoint;
  if (draft.publicBaseUrl.trim() !== saved.publicBaseUrl) patch.publicBaseUrl = next.publicBaseUrl;
  if (draft.usePathStyle !== saved.usePathStyle) patch.usePathStyle = next.usePathStyle;
  if (draft.accessKeyId) patch.accessKeyId = next.accessKeyId;
  if (draft.secretAccessKey) {
    patch.secretAccessKey = next.secretAccessKey;
  }
  if (draft.accessKeyId && draft.secretAccessKey) {
    // A new key pair never goes with the previous pair's session token.
    patch.sessionToken = null;
  }
  return patch;
}

function blockedDistributions(error: unknown): string[] {
  const details = error instanceof GoSvcClientError ? error.details : null;
  if (!details || typeof details !== "object" || !("distributions" in details)) {
    return [];
  }
  return Array.isArray(details.distributions)
    ? details.distributions.filter((name): name is string => typeof name === "string")
    : [];
}

type FormProps = {
  onClose: () => void;
} & (
  | {
      destination?: undefined;
      onSubmit: (input: CdnDestinationCreateInput) => Promise<void>;
      renderImpact?: undefined;
    }
  | {
      destination: CdnDestination;
      onSubmit: (input: CdnDestinationUpdateInput) => Promise<void>;
      /** What the edit reaches, below the fields. */
      renderImpact?: (change: { publicBaseUrl: string; location: boolean }) => ReactNode;
    }
);

/** Adds or edits a saved S3 destination. Mount it when it opens, so it starts from saved values. */
export function CdnDestinationFormDialog(props: FormProps) {
  const { destination, onClose } = props;
  const intl = useIntl();
  const [saved] = useState(() => draftFrom(destination ?? null));
  const [draft, setDraft] = useState(saved);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [failure, setFailure] = useState<{ message: string; distributions: string[] } | null>(null);

  const patch = changedInput(saved, draft);
  const keysValid = destination
    ? (draft.accessKeyId === "" && draft.secretAccessKey === "") ||
      (draft.accessKeyId.length >= MIN_KEY_LENGTH && draft.secretAccessKey.length >= MIN_KEY_LENGTH)
    : draft.accessKeyId.length >= MIN_KEY_LENGTH && draft.secretAccessKey.length >= MIN_KEY_LENGTH;
  const canSubmit =
    !isSubmitting &&
    keysValid &&
    [draft.name, draft.bucket, draft.region, draft.publicBaseUrl].every(
      (value) => value.trim().length > 0,
    ) &&
    (!destination || Object.keys(patch).length > 0);

  function update(next: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...next }));
    setFailure(null);
  }

  async function handleSubmit() {
    setIsSubmitting(true);
    setFailure(null);
    try {
      if (props.destination) {
        await props.onSubmit(patch);
      } else {
        await props.onSubmit(createInput(draft));
      }
    } catch (error) {
      setFailure({
        message: goSvcErrorMessage(error, intl.formatMessage(messages.actionFailed)),
        distributions: blockedDistributions(error),
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isSubmitting) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...(destination ? messages.editTitle : messages.dialogTitle)} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage
              {...(destination ? messages.editDescription : messages.dialogDescription)}
            />
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {TEXT_FIELDS.map(({ field, label, id }) => (
            <Field key={field} className="gap-1.5">
              <FieldLabel htmlFor={id}>
                <FormattedMessage {...label} />
              </FieldLabel>
              <Input
                id={id}
                value={draft[field]}
                disabled={isSubmitting}
                onChange={(event) => update({ [field]: event.target.value })}
              />
            </Field>
          ))}
          <Field className="gap-1.5">
            <FieldLabel htmlFor="cdn-destination-access-key">
              <FormattedMessage {...messages.accessKeyLabel} />
            </FieldLabel>
            <Input
              id="cdn-destination-access-key"
              value={draft.accessKeyId}
              disabled={isSubmitting}
              autoComplete="off"
              onChange={(event) => update({ accessKeyId: event.target.value })}
            />
          </Field>
          <Field className="gap-1.5">
            <FieldLabel htmlFor="cdn-destination-secret">
              <FormattedMessage {...messages.secretKeyLabel} />
            </FieldLabel>
            <Input
              id="cdn-destination-secret"
              type="password"
              value={draft.secretAccessKey}
              disabled={isSubmitting}
              autoComplete="new-password"
              onChange={(event) => update({ secretAccessKey: event.target.value })}
            />
            {destination ? (
              <FieldDescription>
                <FormattedMessage {...messages.keepKeysHint} />
              </FieldDescription>
            ) : null}
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={draft.usePathStyle}
              disabled={isSubmitting}
              onCheckedChange={(checked) => update({ usePathStyle: checked === true })}
            />
            <FormattedMessage {...messages.pathStyleLabel} />
          </label>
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
          {failure ? (
            <Alert announce="urgent" intent="destructive">
              <AlertTitle>
                <FormattedMessage {...messages.saveFailedTitle} />
              </AlertTitle>
              <AlertDescription>
                <p>{failure.message}</p>
                {failure.distributions.length > 0 ? (
                  <p>
                    <FormattedMessage
                      {...messages.blockedDistributions}
                      values={{
                        names: intl.formatList(failure.distributions, { type: "conjunction" }),
                      }}
                    />
                  </p>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            type="button"
            disabled={!canSubmit}
            aria-busy={isSubmitting}
            onClick={() => void handleSubmit()}
          >
            <FormattedMessage
              {...(isSubmitting
                ? messages.verifying
                : destination
                  ? messages.verifyAndSave
                  : messages.create)}
            />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
