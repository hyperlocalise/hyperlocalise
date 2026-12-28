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
import { FormattedMessage, useIntl } from "react-intl";

import { ProblemIcon } from "@/components/ui/app-icons";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { imageTextListMessages as messages } from "./image-text-list.messages";

/**
 * Says that a translation takes more room in an image or a video than the original. Nobody set a
 * limit there, so it is amber and never says how many letters are left.
 */
export function MayNotFit({ longer }: { longer: number }) {
  const intl = useIntl();
  return (
    <Row spacing="0.5u" alignY="start">
      <ProblemIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
      <Text size="small">
        <FormattedMessage
          {...messages.mayNotFitBy}
          values={{
            percent: intl.formatNumber(longer, { style: "percent" }),
            strong: (words) => (
              <Text key="strong" tagName="span" size="inherit" weight="semibold">
                {words}
              </Text>
            ),
          }}
        />
      </Text>
    </Row>
  );
}
