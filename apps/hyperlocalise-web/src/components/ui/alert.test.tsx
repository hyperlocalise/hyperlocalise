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
// @vitest-environment happy-dom

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { Alert, AlertDescription, AlertTitle } from "./alert";
import { SEMANTIC_INTENTS } from "./semantic-intent";

describe("Alert announcement behavior", () => {
  it("maps each behavior to its live role", () => {
    render(
      <>
        <Alert announce="static" data-testid="static">
          Static guidance
        </Alert>
        <Alert announce="polite">Polite update</Alert>
        <Alert announce="urgent">Urgent problem</Alert>
      </>,
    );

    expect(screen.getByTestId("static")).not.toHaveAttribute("role");
    expect(screen.getByTestId("static")).toHaveAttribute("data-announce", "static");
    expect(screen.getByRole("status")).toHaveTextContent("Polite update");
    expect(screen.getByRole("alert")).toHaveTextContent("Urgent problem");
  });

  it("keeps urgent semantics when announce is omitted", () => {
    render(<Alert variant="destructive">Legacy error</Alert>);

    expect(screen.getByRole("alert")).toHaveTextContent("Legacy error");
    expect(screen.getByRole("alert")).toHaveAttribute("data-announce", "urgent");
  });

  it.each(SEMANTIC_INTENTS)("does not let intent %s change the role", (intent) => {
    render(
      <>
        <Alert intent={intent} announce="polite">
          Polite {intent}
        </Alert>
        <Alert intent={intent} announce="static" data-testid="static">
          Static {intent}
        </Alert>
      </>,
    );

    expect(screen.getByRole("status")).toHaveTextContent(`Polite ${intent}`);
    expect(screen.getByTestId("static")).not.toHaveAttribute("role");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps a polite region mounted across content updates", () => {
    const { rerender } = render(
      <Alert announce="polite" intent="info">
        <AlertTitle>Scan running</AlertTitle>
        <AlertDescription>40% complete</AlertDescription>
      </Alert>,
    );
    const region = screen.getByRole("status");

    rerender(
      <Alert announce="polite" intent="warning">
        <AlertTitle>Scan stalled</AlertTitle>
        <AlertDescription>No progress for 5 minutes</AlertDescription>
      </Alert>,
    );

    expect(screen.getByRole("status")).toBe(region);
    expect(region).toHaveTextContent("Scan stalled");
    expect(region).toHaveAttribute("data-intent", "warning");
  });

  it("still honors an explicit role", () => {
    render(<Alert role="note">Gallery notice</Alert>);

    expect(screen.getByRole("note")).toHaveTextContent("Gallery notice");
    expect(screen.getByRole("note")).not.toHaveAttribute("data-announce");
  });
});

describe("Alert size", () => {
  it("takes less room when compact", () => {
    render(
      <Alert announce="static" size="compact" data-testid="compact">
        Short note
      </Alert>,
    );

    expect(screen.getByTestId("compact")).toHaveClass("px-3", "py-2");
    expect(screen.getByTestId("compact")).not.toHaveClass("px-4");
  });
});
