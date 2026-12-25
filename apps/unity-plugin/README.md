# Hyperlocalise for Unity

Sends the text of your String Tables to Hyperlocalise and brings translations back, from the
Unity Editor. It needs Unity 2021.3 or later and Unity's Localization package 1.4.5 or later.

How to install and use it:
[docs.hyperlocalise.com](https://docs.hyperlocalise.com/platform/developers/unity-plugin).

## Work on the plugin

- `Editor/Core` does not use Unity, so its tests run without it:
  `dotnet test Tests~/Hyperlocalise.Tests.csproj`.
- The rest of `Editor` uses the Unity Editor and is only checked there.
- Unity needs a `.meta` file next to every file and folder, except in `Tests~`. Commit the ones it
  writes, and keep the `guid` of those that exist.
