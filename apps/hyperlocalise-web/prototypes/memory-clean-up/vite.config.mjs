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
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, "../..");
const require = createRequire(path.join(web, "node_modules/@storybook/nextjs-vite/package.json"));
const { default: nextjs } = await import(require.resolve("vite-plugin-storybook-nextjs"));
const mock = (name) => path.join(web, ".storybook/mocks", name);
export default {
  root: here,
  base: "./",
  publicDir: false,
  css: { postcss: web },
  plugins: [
    nextjs({ dir: web }),
    { name: "scene-paths", enforce: "pre", transform(code, id) {
      if (id.includes("empty-scene.tsx") || id.includes("unicorn")) return code.replaceAll('"/images/', '"./images/');
    } },
  ],
  resolve: {
    tsconfigPaths: true,
    alias: [
      { find: "@workos-inc/authkit-nextjs/components", replacement: mock("authkit-nextjs-components.tsx") },
      { find: "@workos-inc/widgets", replacement: mock("workos-widgets.tsx") },
      { find: "@/lib/billing/use-ai-features-access", replacement: mock("use-ai-features-access.ts") },
      { find: "@formkit/auto-animate/react", replacement: mock("auto-animate-react.ts") },
      { find: "@/app/auth/leave-workspace/actions", replacement: mock("leave-workspace-actions.ts") },
      { find: /^@\//, replacement: path.join(web, "src") + "/" },
    ],
  },
  build: { rolldownOptions: { output: { codeSplitting: false } }, outDir: "/tmp/proto-dist", emptyOutDir: true, assetsInlineLimit: 0 },
};
