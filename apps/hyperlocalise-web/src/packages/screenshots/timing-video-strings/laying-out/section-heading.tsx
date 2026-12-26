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
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";

/** The heading of a part of the video dialog, with a line of help. */
export function SectionHeading({
  title,
  help,
}: {
  title: MessageDescriptor;
  help: MessageDescriptor;
}) {
  return (
    <Box>
      <Title tagName="h3" typographyRole="group-title">
        <FormattedMessage {...title} />
      </Title>
      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...help} />
      </Text>
    </Box>
  );
}
