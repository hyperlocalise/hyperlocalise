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
import { FormattedMessage } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { AutomationIconTile } from "@/packages/automations/tracking-automations/automation-icon-tile";
import type { AutomationLinkRenderer } from "@/packages/automations/tracking-automations/tracked-automation";

import type { AutomationTemplate } from "./automation-template";
import { automationTemplateCardMessages as messages } from "./automation-template-card.messages";
import { AutomationTemplateFlow } from "./automation-template-flow";

export function AutomationTemplateCard({
  renderLink,
  template,
}: {
  renderLink: AutomationLinkRenderer;
  template: AutomationTemplate;
}) {
  const card = (
    <Card size="sm" background="muted" interactive={template.href !== null}>
      <CardContent>
        <Row spacing="1.5u" alignY="start">
          <AutomationIconTile tone="trigger" className="size-10 rounded-full">
            {template.icon}
          </AutomationIconTile>
          <Rows spacing="1u" minWidth="0">
            <Row spacing="1u" alignY="start">
              <CardTitle>{template.name}</CardTitle>
              {template.href === null ? (
                <Badge variant="outline">
                  <FormattedMessage {...messages.comingSoon} />
                </Badge>
              ) : null}
            </Row>
            <Text lineClamp={2} size="small" tone="subtle" wrapStyle="pretty">
              {template.description}
            </Text>
            <AutomationTemplateFlow steps={template.steps} />
          </Rows>
        </Row>
      </CardContent>
    </Card>
  );

  if (template.href === null) {
    return card;
  }

  return renderLink({
    href: template.href,
    className:
      "rounded-2xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
    children: card,
  });
}
