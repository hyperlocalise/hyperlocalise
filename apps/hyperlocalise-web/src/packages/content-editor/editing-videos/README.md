# Editing videos

Translates a video: `ContentEditorVideoWorkspace` plays source and translation together, and
`ContentEditorVideoInspector` holds the wishes for voice, music and the text on screen.

The app gives `findFrameTextFor`, which finds the text in one frame. It must stay the same function
between renders. The app's version is `content-editor-workspace-video.tsx`.
