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
import { Box } from "@/components/ui/layout/box";
import { useId } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldContent, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { WorkspaceSetupHeadline } from "@/components/workspace-setup/workspace-setup-layout";
import { Row } from "@/components/ui/layout/row";

import {
  useWorkspaceSetupController,
  useWorkspaceSetupStore,
} from "../store/workspace-setup-store-context";
import { SetupSourceLocaleField, SetupTargetLocalesField } from "./setup-locale-fields";
import { workspaceSetupMessages as messages } from "./workspace-setup.messages";

/** Languages most teams add early, offered as one-click suggestions. */
const SUGGESTED_TARGET_LOCALES = ["es-ES", "fr-FR", "de-DE", "ja-JP", "pt-BR", "ko-KR", "zh-CN"];
const SUGGESTION_COUNT = 3;

export const ProjectStep = observer(function ProjectStep() {
  const intl = useIntl();
  const store = useWorkspaceSetupStore();
  const controller = useWorkspaceSetupController();
  const nameId = useId();
  const suggestions = SUGGESTED_TARGET_LOCALES.filter(
    (locale) => locale !== store.sourceLocale && !store.targetLocales.includes(locale),
  ).slice(0, SUGGESTION_COUNT);

  return (
    <>
      <WorkspaceSetupHeadline
        title={<FormattedMessage {...messages.projectTitle} />}
        detail={<FormattedMessage {...messages.projectDetail} />}
      />
      <form
        className="flex flex-col gap-10"
        onSubmit={(event) => {
          event.preventDefault();
          void controller.createProject();
        }}
      >
        <Box width="full" maxWidth="step" display="flex" flexDirection="column" spacing="2.5u">
          {store.projectRequestError ? (
            <Alert variant="destructive">
              <AlertDescription>{store.projectRequestError}</AlertDescription>
            </Alert>
          ) : null}
          <Field>
            <FieldContent>
              <FieldLabel htmlFor={nameId}>
                <FormattedMessage {...messages.projectNameLabel} />
              </FieldLabel>
              <Input
                id={nameId}
                value={store.projectName}
                placeholder={intl.formatMessage(messages.projectNamePlaceholder)}
                onChange={(event) => store.setProjectName(event.target.value)}
                aria-invalid={Boolean(store.projectErrors.name)}
                disabled={store.isCreatingProject}
                autoFocus
              />
              <FieldError>
                {store.projectErrors.name ? intl.formatMessage(messages.projectNameRequired) : null}
              </FieldError>
            </FieldContent>
          </Field>
          <SetupSourceLocaleField
            value={store.sourceLocale}
            onChange={(locale) => store.setSourceLocale(locale)}
            disabled={store.isCreatingProject}
          />
          <SetupTargetLocalesField
            value={store.targetLocales}
            sourceLocale={store.sourceLocale}
            suggestions={suggestions}
            onChange={(locales) => store.setTargetLocales(locales)}
            disabled={store.isCreatingProject}
            error={
              store.projectErrors.targetLocales
                ? intl.formatMessage(messages.targetLocalesRequired)
                : undefined
            }
          />
        </Box>
        <Row spacing="1u" alignY="center">
          <Button
            type="submit"
            size="lg"
            pending={store.isCreatingProject}
            pendingLabel={<FormattedMessage {...messages.creatingProject} />}
          >
            <FormattedMessage {...messages.createProject} />
          </Button>
        </Row>
      </form>
    </>
  );
});
