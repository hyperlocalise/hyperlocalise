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
import type { ReactNode } from "react";

import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";

/** A list of files on the page of a job, with a title as large as those of the parts beside it. */
export function JobFilesSection({
  title,
  description,
  actions,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Rows tagName="section" spacing="1.5u">
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="start"
        wrap="wrap"
        constrainChildren={false}
      >
        <Column width="fluid" minWidth="16rem">
          <Rows spacing="0.5u">
            <Title tagName="h2" typographyRole="card-title">
              {title}
            </Title>
            {description ? (
              <Text size="small" tone="subtle">
                {description}
              </Text>
            ) : null}
          </Rows>
        </Column>
        {actions}
      </Row>
      {children}
    </Rows>
  );
}
