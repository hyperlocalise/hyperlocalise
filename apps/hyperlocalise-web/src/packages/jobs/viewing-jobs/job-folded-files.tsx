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
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Title } from "@/components/ui/typography";

import { jobFoldedFilesMessages as messages } from "./job-folded-files.messages";

/** The files of a job from a TMS, which load only when someone asks for them. */
export function JobFoldedFiles({ renderFiles }: { renderFiles: () => ReactNode }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <Box tagName="section" borderRadius="medium" border="standard" background="muted" padding="2u">
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
      >
        <Title tagName="h2" typographyRole="card-title">
          <FormattedMessage {...messages.sourceFilesHeading} />
        </Title>
        {expanded ? null : (
          <Button size="sm" variant="outline" onClick={() => setExpanded(true)}>
            <FormattedMessage {...messages.showSourceFiles} />
          </Button>
        )}
      </Row>
      {expanded ? (
        renderFiles()
      ) : (
        <Box tagName="p" textSize="small" textTone="subtle" paddingTop="1.5u">
          <FormattedMessage {...messages.sourceFilesCollapsedHint} />
        </Box>
      )}
    </Box>
  );
}
