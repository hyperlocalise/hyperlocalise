# @hyperlocalise/ui

The Hyperlocalise design system as one package, for the web app
([`apps/hyperlocalise-web`](../hyperlocalise-web)) and the Iris desktop app.

> **Not published yet.** `private` is set in `package.json`, so npm refuses to publish it. Today it
> holds the theme and `cn`. The components move here from
> `apps/hyperlocalise-web/src/components/ui` once the work in progress on them has merged
> ([HL-1798](https://linear.app/hyperlocalise/issue/HL-1798)).

## What is in it

| Import                        | What it is                                                                   |
| ----------------------------- | ---------------------------------------------------------------------------- |
| `@hyperlocalise/ui/theme.css` | Design tokens for light and dark, and the Tailwind utilities that use them   |
| `@hyperlocalise/ui/base.css`  | Page defaults: font, border color, scrollbars, right-to-left and Korean text |
| `@hyperlocalise/ui/cn`        | Joins class names, and knows the design-system tokens                        |

## Use it

```css
@import "tailwindcss";
@import "@hyperlocalise/ui/theme.css";
@import "@hyperlocalise/ui/base.css";
```

- **Dark mode:** put `class="dark"` or `data-theme="dark"` on an ancestor.
- **Fonts:** the app loads Google Sans Flex, Google Sans Code and Google Sans (Arabic and Hebrew),
  and sets `--font-google-sans-flex`, `--font-google-sans-code` and `--font-google-sans`.
- **Colors:** Tailwind's default palette is off. Use the tokens in
  [`DESIGN-TOKENS.md`](../hyperlocalise-web/DESIGN-TOKENS.md).

## Work on it

`src/theme.css`, `src/base.css` and `src/cn.ts` are copies. Until the web app installs this package,
edit `src/app/globals.css` or `src/lib/primitives/cn.ts` in the web app, then run:

```bash
pnpm run sync:web
```

CI fails when the copies are out of date. Before you open a pull request:

```bash
vp check --fix
vp exec tsc -p .
vp test run
vp pack && pnpm run verify:pack
```

## License

Business Source License 1.1. See [`LICENSE`](./LICENSE).
