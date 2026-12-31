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
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { Text } from "@/components/ui/typography";
import { SettingsPageBody } from "@/packages/workspace/browsing-settings/settings-layout";

import { EMAIL_GROUPS, EMAIL_NAMES, type EmailType } from "./email-names";
import { EmailLanguage, EmailSheet, type EmailSheetProps } from "./email-sheet";
import { hasOwnWords, type SavedEmail } from "./emails";
import { writingEmailsMessages as messages } from "./writing-emails.messages";

export type EmailsPageViewProps = {
  /** Every email that the workspace has written, or wrote once. */
  saved: readonly SavedEmail[] | undefined;
  isError: boolean;
  onRetry: () => void;
} & Pick<EmailSheetProps, "rules" | "testAddress" | "loadPreview" | "onSave" | "onSendTest">;

/** The emails people get about their work, and which of them are in the workspace's own words. */
export function EmailsPageView({ saved, isError, onRetry, ...editing }: EmailsPageViewProps) {
  const [openType, setOpenType] = useState<EmailType | null>(null);
  const savedOf = (type: EmailType) => saved?.filter((email) => email.type === type) ?? [];

  return (
    <SettingsPageBody width="wide" data-testid="page-notification-emails">
      <Rows spacing="4u">
        <PageHeader
          titleVisibility="visible"
          title={<FormattedMessage {...messages.pageTitle} />}
          description={<FormattedMessage {...messages.pageDescription} />}
        />
        {saved ? (
          EMAIL_GROUPS.map((group) => (
            <Section key={group.id} title={<FormattedMessage {...group.title} />}>
              <List variant="divided" density="compact" frame="outline">
                {group.types.map((type) => (
                  <ListItem key={type}>
                    <EmailRow
                      type={type}
                      locales={savedOf(type)
                        .filter(hasOwnWords)
                        .map(({ locale }) => locale)}
                      onEdit={() => setOpenType(type)}
                    />
                  </ListItem>
                ))}
              </List>
            </Section>
          ))
        ) : isError ? (
          <LoadError title={<FormattedMessage {...messages.loadFailed} />} onRetry={onRetry} />
        ) : (
          <LoadingRows
            label={<FormattedMessage {...messages.loading} />}
            rows={8}
            value
            frame="outline"
          />
        )}
      </Rows>
      {openType ? (
        <EmailSheet
          type={openType}
          saved={savedOf(openType)}
          {...editing}
          onClose={() => setOpenType(null)}
        />
      ) : null}
    </SettingsPageBody>
  );
}

function EmailRow({
  type,
  locales,
  onEdit,
}: {
  type: EmailType;
  /** The languages that have the workspace's own words. */
  locales: readonly string[];
  onEdit: () => void;
}) {
  const intl = useIntl();
  const name = intl.formatMessage(EMAIL_NAMES[type]);
  return (
    <Row spacing="1.5u" alignX="spaceBetween" alignY="center">
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <Text tagName="span" size="small" weight="medium">
          {name}
        </Text>
        {locales.map((locale) => (
          <Badge key={locale} variant="secondary">
            <EmailLanguage locale={locale} />
          </Badge>
        ))}
      </Row>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={intl.formatMessage(messages.editNamed, { email: name })}
        onClick={onEdit}
      >
        <FormattedMessage {...messages.edit} />
      </Button>
    </Row>
  );
}
