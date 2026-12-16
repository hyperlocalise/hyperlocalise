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
import type { ComponentProps, ReactNode } from "react";
import { useActionState, useId, useState } from "react";
import Link from "next/link";
import { useFormStatus } from "react-dom";
import { FormattedMessage, useIntl } from "react-intl";

import { BrandLogomark } from "@/components/brand/brand-logomark";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldContent, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TypographyP } from "@/components/ui/typography";
import { slugifyOrganizationName } from "@/lib/onboarding/slugify-organization-name";

import type { CreateWorkspaceActionState } from "../actions";
import { createWorkspaceAction } from "../actions";
import { onboardingWizardMessages } from "./onboarding-wizard.messages";

function SubmitButton({
  children,
  ...props
}: ComponentProps<typeof Button> & { children: ReactNode }) {
  const { pending } = useFormStatus();

  return (
    <Button className="w-full" disabled={pending} size="lg" {...props}>
      {children}
    </Button>
  );
}

export function OnboardingWizard({
  cancelHref,
  createsAnotherWorkspace = Boolean(cancelHref),
}: {
  /** Adds a Cancel button that goes back to this address. */
  cancelHref?: string;
  /** Set when the person already has a workspace: the form then creates another one. */
  createsAnotherWorkspace?: boolean;
}) {
  const intl = useIntl();
  const [organizationName, setOrganizationName] = useState("");
  const [state, formAction] = useActionState<CreateWorkspaceActionState, FormData>(
    createWorkspaceAction,
    {},
  );
  const organizationNameId = useId();
  const derivedSlug = slugifyOrganizationName(organizationName);

  return (
    <main
      className="dark flex min-h-svh items-center justify-center bg-background px-4 py-10 text-foreground"
      data-testid="page-onboarding"
    >
      <Card className="w-full max-w-sm border-border bg-card">
        <CardContent className="space-y-7 p-6 sm:p-8">
          <div className="space-y-4 text-center">
            <BrandLogomark
              surface="dark"
              width={40}
              height={40}
              sizes="40px"
              alt={intl.formatMessage(onboardingWizardMessages.logoAlt)}
              className="mx-auto size-10 rounded-xl"
            />
            <h1 className="font-heading text-xl font-semibold text-foreground">
              <FormattedMessage
                {...(createsAnotherWorkspace
                  ? onboardingWizardMessages.anotherWorkspaceTitle
                  : onboardingWizardMessages.title)}
              />
            </h1>
            <TypographyP className="leading-6" size="small" tone="subtle">
              <FormattedMessage
                {...(createsAnotherWorkspace
                  ? onboardingWizardMessages.anotherWorkspaceDescription
                  : onboardingWizardMessages.description)}
              />
            </TypographyP>
          </div>

          <form action={formAction} className="space-y-6">
            {createsAnotherWorkspace ? <input type="hidden" name="intent" value="another" /> : null}
            {state.error ? (
              <Alert variant="destructive">
                <AlertDescription>{state.error}</AlertDescription>
              </Alert>
            ) : null}

            <Field>
              <FieldContent className="gap-3">
                <FieldLabel htmlFor={organizationNameId}>
                  <FormattedMessage {...onboardingWizardMessages.workspaceNameLabel} />
                </FieldLabel>
                <Input
                  id={organizationNameId}
                  name="organizationName"
                  placeholder={intl.formatMessage(
                    onboardingWizardMessages.workspaceNamePlaceholder,
                  )}
                  value={organizationName}
                  onChange={(event) => setOrganizationName(event.target.value)}
                  aria-invalid={Boolean(state.fieldErrors?.organizationName)}
                  className="h-11"
                  autoFocus
                />
                <p className="pt-0.5 text-sm leading-relaxed text-muted-foreground">
                  <FormattedMessage
                    {...onboardingWizardMessages.workspaceUrlPreview}
                    values={{
                      slug: derivedSlug,
                      label: (chunks) => <span className="text-subtle-foreground">{chunks}</span>,
                      path: (chunks) => <span className="font-mono text-foreground">{chunks}</span>,
                    }}
                  />
                </p>
                <FieldError>{state.fieldErrors?.organizationName}</FieldError>
              </FieldContent>
            </Field>

            <div className="space-y-3">
              <SubmitButton nativeButton type="submit">
                <FormattedMessage {...onboardingWizardMessages.createWorkspace} />
              </SubmitButton>
              {cancelHref ? (
                <Button
                  className="w-full"
                  size="lg"
                  variant="ghost"
                  nativeButton={false}
                  render={<Link href={cancelHref} />}
                >
                  <FormattedMessage {...onboardingWizardMessages.cancel} />
                </Button>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
