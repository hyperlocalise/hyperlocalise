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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within, waitFor } from "storybook/test";
import { http, HttpResponse, delay } from "msw";
import {
  initialPreferences,
  managedMachineTranslationEngines,
  type LanguageModels,
  type ModelChoice,
  type ModelPreferenceUpdate,
  type OwnKeyMachineTranslationProvider,
} from "@/lib/providers/shared/model-preferences";
import { integrationsOrganizationSlug } from "../../integrations/_components/integrations.fixture";
import { AiEnginePageContent } from "./ai-engine-page-content";

const meta = {
  title: "App/AI Engine/Page",
  component: AiEnginePageContent,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      navigation: {
        pathname: `/org/${integrationsOrganizationSlug}/ai-engine`,
      },
    },
  },
  args: {
    organizationSlug: integrationsOrganizationSlug,
    canManageAiEngine: true,
  },
} satisfies Meta<typeof AiEnginePageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

const route = "/api/orgs/:organizationSlug/provider-credential";
function handlers(
  connected: string[],
  translation?: ModelChoice,
  engines: OwnKeyMachineTranslationProvider[] = [],
  translationByLocale: LanguageModels = {},
  canManage = true,
) {
  const engineConnections = engines.map((provider) => ({
    provider,
    maskedApiKeySuffix: "••••4c:fx",
    lastValidatedAt: "2026-12-24T00:00:00Z",
  }));
  const connections = connected.map((provider) => ({
    provider,
    maskedApiKeySuffix: "••••8F2A",
    lastValidatedAt: "2026-12-19T00:00:00Z",
  }));
  const preferences = initialPreferences();
  preferences.translationByLocale = { ...translationByLocale };
  if (translation) preferences.translation = translation;
  preferences.coding = { source: "managed", provider: "anthropic", id: "claude-sonnet-4-6" };
  if (connected.length)
    preferences.proofreading = { source: "byok", provider: "openai", id: "gpt-5.4-mini" };
  return [
    http.get(route + "/models", () =>
      HttpResponse.json({
        models: {
          preferences,
          connections,
          engineConnections,
          canManage,
          machineTranslationEngines: managedMachineTranslationEngines,
        },
      }),
    ),
    http.put(route + "/models", async ({ request }) => {
      const update = (await request.json()) as ModelPreferenceUpdate;
      if (update.capability !== "translationByLocale") {
        Object.assign(preferences, { [update.capability]: update.choice });
      } else if (update.choice) {
        preferences.translationByLocale[update.locale] = update.choice;
      } else {
        delete preferences.translationByLocale[update.locale];
      }
      return HttpResponse.json({ preferences });
    }),
    http.put(route + "/engines", async ({ request }) => {
      const { provider, apiKey } = (await request.json()) as {
        provider: OwnKeyMachineTranslationProvider;
        apiKey: string;
      };
      if (apiKey === "invalid")
        return HttpResponse.json({ error: "provider_validation_failed" }, { status: 422 });
      engineConnections.push({
        provider,
        maskedApiKeySuffix: "••••" + apiKey.slice(-4),
        lastValidatedAt: "2026-12-24T00:00:00Z",
      });
      return new HttpResponse(null, { status: 204 });
    }),
    http.put(route, async ({ request }) => {
      const { provider, apiKey } = (await request.json()) as { provider: string; apiKey: string };
      if (apiKey === "invalid")
        return HttpResponse.json({ error: "provider_validation_failed" }, { status: 422 });
      const credential = {
        provider,
        maskedApiKeySuffix: "••••" + apiKey.slice(-4),
        lastValidatedAt: "2026-12-20T00:00:00Z",
      };
      const index = connections.findIndex((c) => c.provider === provider);
      if (index >= 0) connections[index] = credential;
      else connections.push(credential);
      return HttpResponse.json({ providerCredential: credential });
    }),
    http.delete(route, ({ request }) => {
      const index = connections.findIndex(
        (c) => c.provider === new URL(request.url).searchParams.get("provider"),
      );
      if (index >= 0) connections.splice(index, 1);
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}

export const Default: Story = {
  parameters: { msw: { handlers: handlers(["openai"]) } },
  play: async ({ canvas, userEvent, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const trigger = await canvas.findByRole("combobox", {
      name: /Translation, GPT-6 Luna, Managed/,
    });
    await expect(canvas.getAllByRole("combobox")).toHaveLength(4);
    await userEvent.click(trigger);
    await userEvent.click((await page.findAllByRole("option", { name: "GPT-6 Astra" }))[0]!);
    await waitFor(() => expect(trigger).toHaveTextContent("GPT-6 Astra"));
    await userEvent.click(canvas.getByRole("button", { name: "Manage OpenAI" }));
    await waitFor(() => expect(page.getByText(/Used by Proofreading/)).toBeVisible());
    await expect(page.queryByRole("button", { name: "Disconnect" })).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(canvas.getByRole("button", { name: "View models" }));
    await waitFor(() => expect(canvas.getByText("Text to speech")).toBeVisible());
  },
};
export const Disconnected: Story = {
  parameters: { msw: { handlers: handlers([]) } },
  play: async ({ canvas, userEvent, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: "Connect OpenAI" }));
    const input = await page.findByLabelText("API key");
    await userEvent.type(input, "invalid");
    await userEvent.click(page.getByRole("button", { name: "Validate and connect" }));
    await waitFor(async () => expect(await page.findByText(/Couldn't validate/)).toBeVisible());
    await userEvent.clear(input);
    await userEvent.type(input, "test-only-1234");
    await userEvent.click(page.getByRole("button", { name: "Validate and connect" }));
    await waitFor(async () => expect(await page.findByText("OpenAI connected")).toBeVisible());
    await userEvent.click(page.getByRole("button", { name: "Choose model" }));
    await waitFor(async () =>
      expect(await page.findByPlaceholderText("Search models…")).toBeVisible(),
    );
    await expect(page.getAllByRole("option", { name: "GPT-6 Luna" })).toHaveLength(2);
    await userEvent.click(page.getAllByRole("option", { name: "GPT-6 Luna" })[1]!);
    await waitFor(async () =>
      expect(
        await canvas.findByRole("combobox", { name: /Translation, GPT-6 Luna, Your key/ }),
      ).toBeVisible(),
    );
  },
};
export const MultipleProvidersConnected: Story = {
  parameters: { msw: { handlers: handlers(["openai", "anthropic"]) } },
};
/** The machine translation group, which only the translation picker has. */
export const MachineTranslationGroup: Story = {
  parameters: { msw: { handlers: handlers(["openai"]) } },
  play: async ({ canvas, userEvent, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const ask = await canvas.findByRole("combobox", { name: /^Ask/ });
    await userEvent.click(ask);
    await expect((await page.findAllByRole("option")).length).toBeGreaterThan(0);
    await expect(page.queryByRole("option", { name: "Lara" })).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(ask).toHaveFocus());

    // Opened and searched with the keyboard alone.
    canvas.getByRole("combobox", { name: /^Translation/ }).focus();
    await userEvent.keyboard("{Enter}");
    await expect((await page.findAllByRole("option")).length).toBeGreaterThan(0);
    await userEvent.keyboard("lara");
    await waitFor(async () =>
      expect(await page.findByRole("option", { name: "Lara" })).toBeVisible(),
    );
    await waitFor(() =>
      expect(page.getByText("Machine translation · Workspace credits")).toBeVisible(),
    );
  },
};
export const LaraSelected: Story = {
  parameters: {
    msw: {
      handlers: handlers(["openai"], { source: "managed", provider: "lara", id: "lara" }),
    },
  },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(
        await canvas.findByRole("combobox", { name: /Translation, Lara, Managed/ }),
      ).toBeVisible(),
    );
    await waitFor(() => expect(canvas.getByText(/billed per source character/)).toBeVisible());
  },
};
/** DeepL connects like a model provider, and only the translation picker lists it. */
export const ConnectDeepL: Story = {
  parameters: { msw: { handlers: handlers([]) } },
  play: async ({ canvas, userEvent, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: "Connect DeepL" }));
    const input = await page.findByLabelText("API key");
    await expect(page.getByText(/DeepL API plan, Free or Pro/)).toBeInTheDocument();
    await userEvent.type(input, "invalid");
    await userEvent.click(page.getByRole("button", { name: "Validate and connect" }));
    await waitFor(async () => expect(await page.findByText(/Check the key, then/)).toBeVisible());
    await userEvent.clear(input);
    await userEvent.type(input, "test-only:fx");
    await userEvent.click(page.getByRole("button", { name: "Validate and connect" }));
    await waitFor(async () => expect(await page.findByText("DeepL connected")).toBeVisible());
    await userEvent.click(page.getByRole("button", { name: "Choose model" }));
    await userEvent.click(await page.findByRole("option", { name: "DeepL" }));
    await waitFor(async () =>
      expect(
        await canvas.findByRole("combobox", { name: /Translation, DeepL, Your key/ }),
      ).toBeVisible(),
    );
    await expect(canvas.getByText(/DeepL bills your account directly/)).toBeInTheDocument();
  },
};
export const OwnEnginesConnected: Story = {
  parameters: {
    msw: {
      handlers: handlers(["openai"], { source: "byok", provider: "deepl", id: "deepl" }, [
        "deepl",
        "google_translate",
      ]),
    },
  },
};
export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(route + "/models", async () => {
          await delay("infinite");
          return HttpResponse.json({});
        }),
      ],
    },
  },
};
/** Someone who may not change it reads the models as plain text. */
export const ReadOnly: Story = {
  parameters: {
    msw: {
      handlers: handlers(
        ["openai"],
        undefined,
        [],
        {
          "ja-JP": { source: "managed", provider: "anthropic", id: "claude-sonnet-4-6" },
          "de-DE": { source: "managed", provider: "lara", id: "lara" },
        },
        false,
      ),
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Ask an admin or localization manager/)).toBeVisible();
    await expect(canvas.getAllByText("GPT-6 Luna").length).toBeGreaterThan(0);
    await expect(canvas.queryByRole("combobox")).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("button", { name: /^(Connect|Manage) |Add language/ }),
    ).not.toBeInTheDocument();
  },
};
export const NoAccess: Story = { args: { canManageAiEngine: false } };

/** The row of the model says that it was saved. */
export const ModelSaved: Story = {
  parameters: { msw: { handlers: handlers(["openai"]) } },
  play: async ({ canvas, userEvent, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("combobox", { name: /^Translation/ }));
    await userEvent.click((await page.findAllByRole("option", { name: "GPT-6 Astra" }))[0]!);
    const saved = await canvas.findByText("Saved");
    await waitFor(() => expect(saved).toBeVisible());
  },
};

/** The model stays as it was, and its row says why. */
export const ModelNotSaved: Story = {
  parameters: {
    msw: {
      handlers: [
        http.put(route + "/models", () =>
          HttpResponse.json({ error: "internal_error" }, { status: 500 }),
        ),
        ...handlers(["openai"]),
      ],
    },
  },
  play: async ({ canvas, userEvent, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("combobox", { name: /^Translation/ }));
    await userEvent.click((await page.findAllByRole("option", { name: "GPT-6 Astra" }))[0]!);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't");
  },
};

const LANGUAGE_MODELS: LanguageModels = {
  "ja-JP": { source: "managed", provider: "anthropic", id: "claude-sonnet-4-6" },
  fr: { source: "byok", provider: "deepl", id: "deepl" },
  "vi-VN": { source: "byok", provider: "openai", id: "gpt-5.4-mini" },
};

/** Some languages translate on a model of their own. */
export const LanguagesWithOwnModel: Story = {
  parameters: {
    msw: { handlers: handlers(["openai"], undefined, ["deepl"], LANGUAGE_MODELS) },
  },
  play: async ({ canvas, userEvent, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await expect(
      await canvas.findByRole("combobox", { name: /Japanese.*Claude Sonnet 4\.6/ }),
    ).toBeVisible();
    // A key that a language needs can't be disconnected.
    await userEvent.click(canvas.getByRole("button", { name: "Manage DeepL" }));
    await waitFor(() => expect(page.getByText(/Used by French/)).toBeVisible());
    await userEvent.keyboard("{Escape}");
  },
};

/** A new language starts on the translation model, and its list of models opens. */
export const GiveLanguageOwnModel: Story = {
  tags: ["!autodocs"],
  parameters: { msw: { handlers: handlers(["openai"]) } },
  play: async ({ canvas, userEvent, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: "Add language" }));
    await userEvent.type(await page.findByPlaceholderText(/Search languages/), "japanese");
    await userEvent.click((await page.findAllByRole("option", { name: /Japanese/ }))[0]!);
    await userEvent.click(await page.findByRole("option", { name: "Claude Sonnet 4.6" }));
    const picker = await canvas.findByRole("combobox", {
      name: /Japanese.*Claude Sonnet 4\.6/,
    });
    await waitFor(() => expect(picker).toBeVisible());
    await userEvent.click(
      canvas.getByRole("button", { name: /Use the translation default for Japanese/ }),
    );
    await waitFor(() => expect(picker).not.toBeInTheDocument());
  },
};
