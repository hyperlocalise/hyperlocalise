import path from "node:path";
import { fileURLToPath } from "node:url";

import type { StorybookConfig } from "@storybook/nextjs-vite";

const storybookDir = path.dirname(fileURLToPath(import.meta.url));

const config: StorybookConfig = {
  stories: ["../src/**/*.mdx", "../src/**/*.stories.@(js|jsx|mjs|ts|tsx)"],
  addons: [
    "@storybook/addon-a11y",
    "@storybook/addon-docs",
    "@storybook/addon-mcp",
    "@storybook/addon-vitest",
    // @hyperlocalise/storybook from this repository; customers register it by package name.
    path.resolve(storybookDir, "../../storybook-addon"),
  ],
  framework: "@storybook/nextjs-vite",
  staticDirs: ["../public"],
  async viteFinal(viteConfig) {
    const authkitComponentsMock = path.resolve(
      storybookDir,
      "./mocks/authkit-nextjs-components.tsx",
    );
    const workosWidgetsMock = path.resolve(storybookDir, "./mocks/workos-widgets.tsx");
    const emptyCssMock = path.resolve(storybookDir, "./mocks/empty.css");
    const aiFeaturesAccessMock = path.resolve(storybookDir, "./mocks/use-ai-features-access.ts");
    const allLocaleCatalogs = path.resolve(storybookDir, "../src/lib/app-i18n/catalogs.server.ts");
    const autoAnimateReactMock = path.resolve(storybookDir, "./mocks/auto-animate-react.ts");
    const leaveWorkspaceActionsMock = path.resolve(
      storybookDir,
      "./mocks/leave-workspace-actions.ts",
    );

    viteConfig.resolve ??= {};
    const existingAlias = viteConfig.resolve.alias;

    if (Array.isArray(existingAlias)) {
      // Ahead of the app's own aliases: the first match wins, and "@" matches every app path.
      viteConfig.resolve.alias = [
        {
          // Stories switch locale without a server, so load every catalog.
          find: "#app-i18n/catalogs",
          replacement: allLocaleCatalogs,
        },
        {
          find: "@workos-inc/authkit-nextjs/components",
          replacement: authkitComponentsMock,
        },
        {
          find: "@workos-inc/widgets/styles.css",
          replacement: emptyCssMock,
        },
        {
          find: "@radix-ui/themes/styles.css",
          replacement: emptyCssMock,
        },
        {
          find: "@workos-inc/widgets",
          replacement: workosWidgetsMock,
        },
        {
          find: "@/lib/billing/use-ai-features-access",
          replacement: aiFeaturesAccessMock,
        },
        {
          find: "@formkit/auto-animate/react",
          replacement: autoAnimateReactMock,
        },
        {
          find: "@/app/auth/leave-workspace/actions",
          replacement: leaveWorkspaceActionsMock,
        },
        ...existingAlias,
      ];
    } else {
      viteConfig.resolve.alias = Object.assign(
        {
          "#app-i18n/catalogs": allLocaleCatalogs,
          "@workos-inc/authkit-nextjs/components": authkitComponentsMock,
          "@workos-inc/widgets/styles.css": emptyCssMock,
          "@radix-ui/themes/styles.css": emptyCssMock,
          "@workos-inc/widgets": workosWidgetsMock,
          "@/lib/billing/use-ai-features-access": aiFeaturesAccessMock,
          "@formkit/auto-animate/react": autoAnimateReactMock,
          "@/app/auth/leave-workspace/actions": leaveWorkspaceActionsMock,
        },
        existingAlias && !Array.isArray(existingAlias) ? existingAlias : {},
      );
    }

    return viteConfig;
  },
};
export default config;
