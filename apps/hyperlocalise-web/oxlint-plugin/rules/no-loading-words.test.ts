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
import { describe, expect, it } from "vite-plus/test";

import { lint } from "../test/lint.ts";

const rule = "no-loading-words";

describe("hyperlocalise/no-loading-words", () => {
  it.each([
    "<Text><FormattedMessage {...messages.loading} /></Text>",
    "<Text><FormattedMessage {...messages.loadingFiles} /></Text>",
    "<Text>{isLoading ? <FormattedMessage {...messages.previewLoading} /> : null}</Text>",
    "<Text>{intl.formatMessage(messages.loading)}</Text>",
    "<Notice title={<FormattedMessage {...messages.loading} />} />",
  ])("reports %s", (jsx) => {
    expect(lint(rule, `const a = ${jsx};`)).toHaveLength(1);
  });

  it.each([
    "<LoadingRows label={<FormattedMessage {...messages.loading} />} />",
    "<Skeleton aria-label={intl.formatMessage(messages.loading)} />",
    "<VisuallyHidden><FormattedMessage {...messages.loading} /></VisuallyHidden>",
    // A button that is busy says so in its own place.
    "<Button pendingLabel={<FormattedMessage {...messages.loadingMore} />} />",
    // Not about waiting.
    "<Text><FormattedMessage {...messages.uploading} /></Text>",
    "<Text><FormattedMessage {...messages.loadError} /></Text>",
  ])("allows %s", (jsx) => {
    expect(lint(rule, `const a = ${jsx};`)).toEqual([]);
  });
});
