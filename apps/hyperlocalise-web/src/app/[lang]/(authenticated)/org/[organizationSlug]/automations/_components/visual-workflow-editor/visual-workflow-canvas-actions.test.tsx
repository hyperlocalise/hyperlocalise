// @vitest-environment happy-dom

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
import { render } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import {
  useVisualWorkflowCanvasActions,
  VisualWorkflowCanvasActionsProvider,
} from "./visual-workflow-canvas-actions";

const onAddFromNode = () => {};

describe("VisualWorkflowCanvasActionsProvider", () => {
  it("leaves its readers alone when it renders again with the same props", () => {
    let renders = 0;
    function Reader() {
      useVisualWorkflowCanvasActions();
      renders += 1;
      return null;
    }
    // The same element each time, so only a change of context can render the reader again.
    const reader = <Reader />;
    const issueNodeIds = new Set(["http"]);
    const tree = (pointedNodeId: string | null) => (
      <VisualWorkflowCanvasActionsProvider
        onAddFromNode={onAddFromNode}
        issueNodeIds={issueNodeIds}
        pointedNodeId={pointedNodeId}
      >
        {reader}
      </VisualWorkflowCanvasActionsProvider>
    );

    const { rerender } = render(tree(null));
    rerender(tree(null));
    expect(renders).toBe(1);

    rerender(tree("http"));
    expect(renders).toBe(2);
  });
});
