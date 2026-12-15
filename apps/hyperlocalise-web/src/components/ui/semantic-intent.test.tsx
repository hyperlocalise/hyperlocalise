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

import { createRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { Alert, AlertDescription, AlertTitle } from "./alert";
import { Badge, badgeVariants } from "./badge";
import { SEMANTIC_INTENTS } from "./semantic-intent";

describe("semantic intent styling", () => {
  for (const intent of SEMANTIC_INTENTS) {
    for (const appearance of ["solid", "muted"] as const) {
      it(`renders ${intent} ${appearance} with matching Badge and Alert tokens`, () => {
        render(
          <>
            <Badge intent={intent} appearance={appearance}>
              Badge
            </Badge>
            <Alert intent={intent} appearance={appearance}>
              <AlertTitle>Notice</AlertTitle>
              <AlertDescription>Notice details</AlertDescription>
            </Alert>
          </>,
        );
        const badge = screen.getByText("Badge");
        const alert = screen.getByRole("alert");
        const classes =
          appearance === "solid"
            ? [`bg-${intent}-solid`, `text-${intent}-foreground`, `border-${intent}-solid`]
            : [`bg-${intent}-muted`, `text-${intent}`, `border-${intent}-border`];
        for (const element of [badge, alert]) {
          expect(element).toHaveClass(...classes);
          expect(element).toHaveAttribute("data-intent", intent);
          expect(element).toHaveAttribute("data-appearance", appearance);
          expect(element).not.toHaveAttribute("intent");
          expect(element).not.toHaveAttribute("appearance");
        }
        expect(badge).not.toHaveAttribute("role");
        expect(badge).not.toHaveAttribute("aria-live");
        expect(screen.getByText("Notice details")).toHaveClass(
          "group-data-[intent]/alert:text-inherit",
        );
      });
    }
  }

  it("uses component defaults when only one semantic prop is provided", () => {
    render(
      <>
        <Badge intent="warning">Badge intent</Badge>
        <Badge appearance="muted">Badge appearance</Badge>
        <Alert intent="success" data-testid="alert-intent" />
        <Alert appearance="solid" data-testid="alert-appearance" />
      </>,
    );
    expect(screen.getByText("Badge intent")).toHaveClass(
      "bg-warning-solid",
      "text-warning-foreground",
    );
    expect(screen.getByText("Badge appearance")).toHaveClass("bg-primary-muted", "text-primary");
    expect(screen.getByTestId("alert-intent")).toHaveClass("bg-success-muted", "text-success");
    expect(screen.getByTestId("alert-appearance")).toHaveClass(
      "bg-neutral-solid",
      "text-neutral-foreground",
    );
  });

  it("ignores legacy variants whenever either semantic prop is supplied", () => {
    render(
      <>
        <Badge variant="warning" intent="success">
          Intent wins
        </Badge>
        <Badge variant="destructive" appearance="muted">
          Appearance wins
        </Badge>
        <Alert variant="destructive" intent="info" data-testid="notice-intent" />
        <Alert variant="destructive" appearance="solid" data-testid="notice-appearance" />
      </>,
    );
    expect(screen.getByText("Intent wins")).toHaveClass(
      "bg-success-solid",
      "text-success-foreground",
    );
    expect(screen.getByText("Intent wins")).not.toHaveClass("bg-warning-muted", "text-warning");
    expect(screen.getByText("Appearance wins")).toHaveClass("bg-primary-muted", "text-primary");
    for (const notice of [
      screen.getByTestId("notice-intent"),
      screen.getByTestId("notice-appearance"),
    ]) {
      expect(notice).not.toHaveClass("bg-card");
      expect(notice).not.toHaveClass("text-destructive");
      expect(notice).not.toHaveClass("*:data-[slot=alert-description]:text-destructive/90");
    }
    expect(badgeVariants({ variant: "outline", intent: "info", appearance: "muted" })).toContain(
      "bg-info-muted",
    );
    expect(badgeVariants({ variant: "outline", intent: "info" })).not.toContain("bg-input/30");
  });

  it("preserves linked Badge rendering, refs, events, and accessibility props", () => {
    const onClick = vi.fn();
    const ref = createRef<HTMLAnchorElement>();
    render(
      <Badge
        intent="info"
        appearance="muted"
        render={<a href="#details" ref={ref} />}
        onClick={onClick}
        aria-invalid="true"
        className="ms-2"
      >
        Details
      </Badge>,
    );
    const link = screen.getByRole("link", { name: "Details" });
    expect(link).toHaveAttribute("href", "#details");
    expect(link).toHaveAttribute("aria-invalid", "true");
    expect(link).toHaveAttribute("data-slot", "badge");
    expect(link).toHaveClass("focus-visible:ring-[3px]", "aria-invalid:border-destructive", "ms-2");
    expect(ref.current).toBe(link);
    fireEvent.click(link);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("keeps announcement behavior independent of intent", () => {
    render(
      <>
        <Alert intent="success" announce="polite">
          Polite update
        </Alert>
        <Alert intent="destructive" announce="static" data-testid="static-notice">
          Static notice
        </Alert>
        <Alert intent="info" announce="urgent">
          Urgent update
        </Alert>
      </>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Polite update");
    expect(screen.getByTestId("static-notice")).not.toHaveAttribute("role");
    expect(screen.getByRole("alert")).toHaveTextContent("Urgent update");
  });
});

describe("legacy compatibility", () => {
  const badgeCases = [
    ["default", "bg-primary-solid", "text-primary-foreground"],
    ["secondary", "bg-secondary", "text-secondary-foreground"],
    ["destructive", "bg-destructive-muted", "text-destructive"],
    ["success", "bg-success-solid", "text-success-foreground"],
    ["warning", "bg-warning-muted", "text-warning"],
    ["outline", "bg-input/30", "text-foreground"],
    ["ghost", "hover:bg-muted", "hover:text-muted-foreground"],
    ["link", "text-primary", "hover:underline"],
  ] as const;
  it.each(badgeCases)("preserves Badge variant %s", (variant, ...classes) => {
    render(<Badge variant={variant}>Legacy</Badge>);
    expect(screen.getByText("Legacy")).toHaveClass(...classes);
    expect(screen.getByText("Legacy")).not.toHaveAttribute("data-intent");
  });

  it("preserves default Badge and Alert surfaces and destructive Alert styling", () => {
    render(
      <>
        <Badge>Default badge</Badge>
        <Alert data-testid="default-alert">
          <AlertDescription>Default description</AlertDescription>
        </Alert>
        <Alert variant="destructive" data-testid="destructive-alert" />
      </>,
    );
    expect(screen.getByText("Default badge")).toHaveClass(
      "bg-primary-solid",
      "text-primary-foreground",
    );
    expect(screen.getByTestId("default-alert")).toHaveClass("bg-card", "text-card-foreground");
    expect(screen.getByText("Default description")).toHaveClass("text-muted-foreground");
    expect(screen.getByTestId("default-alert")).not.toHaveAttribute("data-intent");
    expect(screen.getByTestId("destructive-alert")).toHaveClass(
      "bg-card",
      "text-destructive",
      "*:data-[slot=alert-description]:text-destructive/90",
    );
    expect(screen.getAllByRole("alert")).toHaveLength(2);
  });
});
