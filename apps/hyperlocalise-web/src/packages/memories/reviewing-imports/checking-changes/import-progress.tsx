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

import { useFailureNotice } from "@/components/ui/failure-notice";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { OperationProgress } from "@/components/ui/operation-progress";

import { memoryImportReviewMessages as messages } from "../memory-import-review.messages";
import { useCancelImport } from "./use-cancel-import";

/** What a queued or running import is doing. A preview has saved nothing, so it can be cancelled. */
export function ImportProgress({
  isPreview,
  canCancel,
  onCancel,
}: {
  isPreview: boolean;
  canCancel: boolean;
  onCancel: () => Promise<unknown>;
}) {
  const failure = useFailureNotice();
  const cancel = useCancelImport(onCancel, failure);
  return (
    <Rows spacing="1.5u">
      <OperationProgress
        key={isPreview ? "preview" : "apply"}
        label={<FormattedMessage {...(isPreview ? messages.readingFile : messages.importing)} />}
        slowHint={<FormattedMessage {...messages.slowHint} />}
      />
      {isPreview && canCancel ? (
        <Row spacing="1u" constrainChildren={false}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            pending={cancel.isPending}
            disabled={cancel.isPending || cancel.isCancelled}
            onClick={() => cancel.start()}
          >
            <FormattedMessage {...messages.cancel} />
          </Button>
        </Row>
      ) : null}
      {failure.notice}
    </Rows>
  );
}
