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
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";

import type { JobLinkRenderer, TrackedJob } from "../tracked-job";
import { jobActionsMessages as messages } from "./job-actions.messages";

export function JobActions({
  job,
  renderJobLink,
}: {
  job: Pick<TrackedJob, "detailHref" | "editorHref">;
  renderJobLink: JobLinkRenderer;
}) {
  const intl = useIntl();
  const detailsLabel = intl.formatMessage(messages.details);
  const openEditorLabel = intl.formatMessage(messages.openEditor);

  return (
    <Row
      spacing="1u"
      alignX="end"
      alignY="center"
      wrap="wrap"
      constrainChildren={false}
      width="auto"
    >
      {job.detailHref ? (
        renderJobLink({ href: job.detailHref, kind: "details", children: detailsLabel })
      ) : (
        <Button variant="outline" size="sm" width="content" disabled>
          {detailsLabel}
        </Button>
      )}
      {job.editorHref
        ? renderJobLink({
            href: job.editorHref,
            kind: "content-editor",
            children: openEditorLabel,
          })
        : null}
    </Row>
  );
}
