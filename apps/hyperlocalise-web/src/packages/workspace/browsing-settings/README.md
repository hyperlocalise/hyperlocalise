# Browsing settings

The menu of the settings and the frame around each settings page.

- `settings-nav.tsx`: `SettingsNav`, the menu
- `settings-sections.ts`: the pages and groups there are
- `settings-nav-items.ts`: the name and icon of each page, which the command menu uses too
- `settings-layout.tsx`: `SettingsLayoutFrame`, the menu beside a page, and `SettingsPageBody`, the page

```tsx
<SettingsLayoutFrame
  nav={
    <SettingsNav
      groups={groups}
      activeItem="members"
      renderItemLink={(href, props) => <Link href={href} {...props} />}
    />
  }
>
  {page}
</SettingsLayoutFrame>
```

The app says which pages someone can open and where they are.
