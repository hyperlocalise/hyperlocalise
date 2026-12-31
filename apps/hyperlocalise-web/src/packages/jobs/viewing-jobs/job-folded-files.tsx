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

import { JobFilesSection } from "./job-files-section";
import { jobFoldedFilesMessages as messages } from "./job-folded-files.messages";

/** The files of a job from a TMS, which load only when someone asks for them. */
export function JobFoldedFiles({ renderFiles }: { renderFiles: () => ReactNode }) {
  const [expanded, setExpanded] = useState(false);

  // The files bring their own heading.
  if (expanded) return renderFiles();
  return (
    <JobFilesSection
      title={<FormattedMessage {...messages.sourceFilesHeading} />}
      description={<FormattedMessage {...messages.sourceFilesCollapsedHint} />}
      actions={
        <Button size="sm" variant="outline" onClick={() => setExpanded(true)}>
          <FormattedMessage {...messages.showSourceFiles} />
        </Button>
      }
    />
  );
}
