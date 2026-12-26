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
import { createContext, useContext, useEffect, useId, useMemo } from "react";
import Link from "next/link";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldContent, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, TypographyP } from "@/components/ui/typography";
import {
  WORKSPACE_SETUP_SCENES,
  WORKSPACE_SETUP_STEP_COUNT,
  WorkspaceSetupHeadline,
  WorkspaceSetupLayout,
} from "@/components/workspace-setup/workspace-setup-layout";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import {
  CreateWorkspaceController,
  type CreateWorkspaceControllerPorts,
} from "../controllers/create-workspace-controller";
import { CreateWorkspaceStore } from "../store/create-workspace-store";
import { onboardingWizardMessages } from "./onboarding-wizard.messages";

/** Error codes go-svc answers workspace creation with, mapped to what the person reads. */
function workspaceCreateErrorMessage(error: unknown, intl: IntlShape) {
  if (error instanceof GoSvcClientError) {
    if (error.code === "workspace_slug_conflict") {
      return intl.formatMessage(onboardingWizardMessages.slugConflict);
    }
    if (error.code === "workos_server_not_configured" || error.code === "account_unavailable") {
      return intl.formatMessage(onboardingWizardMessages.unavailable);
    }
    if (error.code === "invalid_workspace_payload") {
      return intl.formatMessage(onboardingWizardMessages.nameBlocked);
    }
  }
  return goSvcErrorMessage(error, intl.formatMessage(onboardingWizardMessages.createFailed));
}

/**
 * The page a new workspace opens on: it marks the workspace active, then starts the
 * setup steps.
 */
export function workspaceSetupEntryPath(slug: string) {
  return `/auth/select-organization/${encodeURIComponent(slug)}?returnTo=${encodeURIComponent(
    `/auth/setup/${slug}`,
  )}`;
}

function createWorkspacePorts(
  client: GoSvcClient,
  intl: IntlShape,
  onCreated?: (workspace: { slug: string; name: string }) => void,
): CreateWorkspaceControllerPorts {
  return {
    async createWorkspace(input) {
      try {
        const workspace = await client.account.createWorkspace(input);
        if (!workspace.slug) {
          throw new Error(intl.formatMessage(onboardingWizardMessages.missingSlug));
        }
        return workspace.slug;
      } catch (error) {
        if (error instanceof Error && !(error instanceof GoSvcClientError)) {
          throw error;
        }
        throw new Error(workspaceCreateErrorMessage(error, intl), { cause: error });
      }
    },
    openWorkspace(workspace) {
      if (onCreated) {
        onCreated(workspace);
        return;
      }
      window.location.assign(workspaceSetupEntryPath(workspace.slug));
    },
    fallbackErrorMessage: intl.formatMessage(onboardingWizardMessages.createFailed),
  };
}

type CreateWorkspaceContextValue = {
  store: CreateWorkspaceStore;
  controller: CreateWorkspaceController;
};

const CreateWorkspaceContext = createContext<CreateWorkspaceContextValue | null>(null);

function useCreateWorkspace() {
  const value = useContext(CreateWorkspaceContext);
  if (!value) {
    throw new Error("useCreateWorkspace must be used within OnboardingWizard");
  }
  return value;
}

const nameErrorMessages = {
  too_short: onboardingWizardMessages.nameTooShort,
  blocked: onboardingWizardMessages.nameBlocked,
} as const;

const WorkspaceForm = observer(function WorkspaceForm({ cancelHref }: { cancelHref?: string }) {
  const intl = useIntl();
  const { store, controller } = useCreateWorkspace();
  const organizationNameId = useId();

  return (
    <form
      className="flex w-full max-w-[460px] flex-col gap-10"
      onSubmit={(event) => {
        event.preventDefault();
        void controller.create();
      }}
    >
      {store.requestError ? (
        <Alert variant="destructive">
          <AlertDescription>{store.requestError}</AlertDescription>
        </Alert>
      ) : null}

      <Field>
        <FieldContent>
          <FieldLabel htmlFor={organizationNameId}>
            <FormattedMessage {...onboardingWizardMessages.workspaceNameLabel} />
          </FieldLabel>
          <Input
            id={organizationNameId}
            name="organizationName"
            placeholder={intl.formatMessage(onboardingWizardMessages.workspaceNamePlaceholder)}
            value={store.name}
            onChange={(event) => store.setName(event.target.value)}
            aria-invalid={Boolean(store.nameError)}
            disabled={store.isCreating}
            autoFocus
          />
          <Box paddingTop="0.25u">
            <Text size="small" tone="subtle">
              <FormattedMessage
                {...onboardingWizardMessages.workspaceUrlPreview}
                values={{
                  slug: store.slugPreview,
                  label: (chunks) => (
                    <Text tagName="span" size="small" tone="subtlest">
                      {chunks}
                    </Text>
                  ),
                  path: (chunks) => (
                    <Text tagName="span" size="small" tone="content" font="mono">
                      {chunks}
                    </Text>
                  ),
                }}
              />
            </Text>
          </Box>
          <FieldError>
            {store.nameError ? intl.formatMessage(nameErrorMessages[store.nameError]) : null}
          </FieldError>
        </FieldContent>
      </Field>

      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        {cancelHref ? (
          <Button size="lg" variant="secondary" render={<Link href={cancelHref} />}>
            <FormattedMessage {...onboardingWizardMessages.cancel} />
          </Button>
        ) : null}
        <Button
          type="submit"
          size="lg"
          pending={store.isCreating}
          pendingLabel={<FormattedMessage {...onboardingWizardMessages.creatingWorkspace} />}
        >
          <FormattedMessage {...onboardingWizardMessages.createWorkspace} />
        </Button>
      </Row>
    </form>
  );
});

export function OnboardingWizard({
  cancelHref,
  createsAnotherWorkspace = Boolean(cancelHref),
  signedInAs,
  onCreated,
}: {
  /** Adds a Cancel button that goes back to this address. */
  cancelHref?: string;
  /** Set when the person already has a workspace: the form then creates another one. */
  createsAnotherWorkspace?: boolean;
  /** Name or email of the signed-in person, shown in the footer. */
  signedInAs?: string;
  /** Replaces opening the new workspace; for stories. */
  onCreated?: (workspace: { slug: string; name: string }) => void;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const store = useMemo(
    () => new CreateWorkspaceStore(createsAnotherWorkspace),
    [createsAnotherWorkspace],
  );
  const controller = useMemo(() => new CreateWorkspaceController(store), [store]);
  const ports = useMemo(
    () => createWorkspacePorts(client, intl, onCreated),
    [client, intl, onCreated],
  );
  useEffect(() => {
    controller.configure(ports);
  }, [controller, ports]);
  useEffect(() => {
    controller.start();
    return () => controller.dispose();
  }, [controller]);
  const contextValue = useMemo(() => ({ store, controller }), [store, controller]);

  return (
    <CreateWorkspaceContext.Provider value={contextValue}>
      <WorkspaceSetupLayout
        progress={{ current: 1, total: WORKSPACE_SETUP_STEP_COUNT }}
        scene={WORKSPACE_SETUP_SCENES.workspace}
        signedInAs={signedInAs}
      >
        <Rows spacing="2u">
          <WorkspaceSetupHeadline
            title={
              <FormattedMessage
                {...(createsAnotherWorkspace
                  ? onboardingWizardMessages.anotherWorkspaceTitle
                  : onboardingWizardMessages.title)}
              />
            }
            detail={null}
          />
          <TypographyP maxWidth="29rem" lineHeight="relaxed" tone="subtle">
            <FormattedMessage
              {...(createsAnotherWorkspace
                ? onboardingWizardMessages.anotherWorkspaceDescription
                : onboardingWizardMessages.description)}
            />
          </TypographyP>
        </Rows>

        <WorkspaceForm cancelHref={cancelHref} />
      </WorkspaceSetupLayout>
    </CreateWorkspaceContext.Provider>
  );
}
