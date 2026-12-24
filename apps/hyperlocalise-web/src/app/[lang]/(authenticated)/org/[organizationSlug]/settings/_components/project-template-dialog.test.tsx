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

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { DEFAULT_QA_SCORING_POLICY } from "@/lib/qa/qa-scoring";
import { describe, expect, it, vi } from "vite-plus/test";

import { ProjectTemplateDialog } from "./project-template-dialog";
import {
  createEmptyProjectTemplateForm,
  type ProjectTemplateFormValues,
} from "./project-template-form";

function renderDialog(
  onSubmit: (values: unknown) => void,
  defaultJobTemplateId: string | null,
  overrides: Partial<ProjectTemplateFormValues> = {},
) {
  render(
    <IntlProvider locale="en" messages={{}}>
      <ProjectTemplateDialog
        open
        mode="edit"
        initialValues={{
          ...createEmptyProjectTemplateForm(),
          name: "UI strings",
          sourceLocale: "en-US",
          targetLocales: ["fr-FR"],
          defaultJobTemplateId,
          ...overrides,
        }}
        teams={[]}
        memories={[]}
        glossaries={[]}
        jobTemplates={[
          { id: "jt-mtpe", name: "MTPE (post-edit)" },
          { id: "jt-tep", name: "TEP (edit, proofread)" },
        ]}
        isSaving={false}
        onOpenChange={vi.fn()}
        onSubmit={onSubmit}
      />
    </IntlProvider>,
  );
}

describe("ProjectTemplateDialog", () => {
  it("saves the default job template picked in the editor", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderDialog(onSubmit, null);

    const select = await screen.findByRole("combobox", { name: "Default job template" });
    expect(select).toHaveTextContent("None");
    await user.click(select);
    await user.click(await screen.findByRole("option", { name: "TEP (edit, proofread)" }));
    await user.click(screen.getByRole("button", { name: /Save/ }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ defaultJobTemplateId: "jt-tep" }),
      ),
    );
  });

  it("saves what new projects need before they deliver", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderDialog(onSubmit, null);

    const select = await screen.findByRole("combobox", { name: "Deliver translations" });
    expect(select).toHaveTextContent("Any time");
    await user.click(select);
    await user.click(await screen.findByRole("option", { name: "After two reviews" }));
    await user.click(screen.getByRole("button", { name: /Save/ }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ deliveryRequirement: "two_reviews" }),
      ),
    );
  });

  it("clears the default job template with None", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderDialog(onSubmit, "jt-mtpe");

    const select = await screen.findByRole("combobox", { name: "Default job template" });
    expect(select).toHaveTextContent("MTPE (post-edit)");
    await user.click(select);
    await user.click(await screen.findByRole("option", { name: "None" }));
    await user.click(screen.getByRole("button", { name: /Save/ }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ defaultJobTemplateId: null }),
      ),
    );
  });

  it("shows custom QA settings and resets them to the defaults", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderDialog(onSubmit, null, {
      qaCheckPolicy: {
        length: { enabled: true, severity: "error" },
        spelling: { enabled: false, severity: "warning" },
      } as unknown as ProjectTemplateFormValues["qaCheckPolicy"],
      qaScoringPolicy: { ...DEFAULT_QA_SCORING_POLICY, enabled: true, passThreshold: 90 },
      placeholderPatterns: "%\\w+%",
    });

    const status = await screen.findByTestId("project-template-qa-status");
    expect(status).toHaveTextContent("with 1 check turned on");
    expect(status).toHaveTextContent("quality scoring settings");

    await user.click(screen.getByRole("button", { name: "Use default QA checks" }));
    expect(status).toHaveTextContent("New projects start with the default QA checks");
    await user.click(screen.getByRole("button", { name: /Save/ }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          qaCheckPolicy: null,
          qaScoringPolicy: null,
          placeholderPatterns: "%\\w+%",
        }),
      ),
    );
  });
});
