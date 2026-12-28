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
import type { ComponentProps } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { glossaryProposalsMessages as messages } from "@/packages/glossaries/reviewing-proposals/glossary-proposals.messages";
import { ProposeTermPopover } from "@/packages/glossaries/reviewing-proposals/propose-term-popover";

import { invalidateGlossaryContents } from "./invalidate-glossary";

/** `ProposeTermPopover` that sends the term to the glossary's managers. */
export function WorkspaceProposeTermPopover({
  organizationSlug,
  glossaryId,
  ...props
}: Omit<ComponentProps<typeof ProposeTermPopover>, "onPropose"> & {
  organizationSlug: string;
  glossaryId: string;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  return (
    <ProposeTermPopover
      {...props}
      onPropose={async (suggestion) => {
        try {
          await goSvcClient.glossary.proposals.create(organizationSlug, glossaryId, {
            ...suggestion,
            source: "contributor",
          });
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.sendFailed)));
        }
        void invalidateGlossaryContents(queryClient, organizationSlug, glossaryId);
      }}
    />
  );
}
