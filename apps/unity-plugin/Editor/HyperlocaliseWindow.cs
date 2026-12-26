using System;
using System.Threading;
using System.Threading.Tasks;
using UnityEditor;
using UnityEngine;

namespace Hyperlocalise.Editor
{
    /// <summary>Window > Hyperlocalise.</summary>
    public sealed class HyperlocaliseWindow : EditorWindow
    {
        string status = "";
        MessageType statusType = MessageType.None;
        float share;
        CancellationTokenSource running;

        [MenuItem("Window/Hyperlocalise")]
        static void Open() => GetWindow<HyperlocaliseWindow>("Hyperlocalise").minSize = new Vector2(360, 260);

        void OnDisable() => running?.Cancel();

        void OnGUI()
        {
            var settings = HyperlocaliseSettings.instance;
            using (new EditorGUI.DisabledScope(running != null))
            {
                DrawSettings(settings);
                EditorGUILayout.Space();
                var ready = settings.ProjectId.Length > 0 && HyperlocaliseSettings.ApiKey.Length > 0;
                using (new EditorGUI.DisabledScope(!ready))
                using (new EditorGUILayout.HorizontalScope())
                {
                    if (GUILayout.Button(new GUIContent("Push", "Send the source text of all String Tables")))
                    {
                        Run(sync => sync.Push(running.Token));
                    }
                    if (GUILayout.Button(new GUIContent("Pull", "Write translations into the String Tables")))
                    {
                        Run(sync => sync.Pull(running.Token));
                    }
                }
                using (new EditorGUI.DisabledScope(!ready))
                {
                    if (GUILayout.Button(new GUIContent("Push existing translations", "Send the translations that are already in Unity, for review")))
                    {
                        Run(sync => sync.PushTranslations(running.Token));
                    }
                }
            }
            if (running != null)
            {
                EditorGUI.ProgressBar(EditorGUILayout.GetControlRect(), share, status);
                if (GUILayout.Button("Cancel"))
                {
                    running.Cancel();
                }
            }
            else if (status.Length > 0)
            {
                EditorGUILayout.HelpBox(status, statusType);
            }
        }

        static void DrawSettings(HyperlocaliseSettings settings)
        {
            if (HyperlocaliseSettings.ApiKeyIsFromEnvironment)
            {
                EditorGUILayout.LabelField("API key", "From HYPERLOCALISE_API_KEY");
            }
            else
            {
                EditorGUI.BeginChangeCheck();
                var key = EditorGUILayout.PasswordField(new GUIContent("API key", "Kept on this computer, not in the project"), HyperlocaliseSettings.ApiKey);
                if (EditorGUI.EndChangeCheck())
                {
                    HyperlocaliseSettings.ApiKey = key;
                }
            }
            EditorGUI.BeginChangeCheck();
            settings.ProjectId = EditorGUILayout.TextField("Project ID", settings.ProjectId);
            settings.Folder = EditorGUILayout.TextField(new GUIContent("Folder", "Where the tables go in the Hyperlocalise project"), settings.Folder);
            settings.ApprovedOnly = EditorGUILayout.Toggle(new GUIContent("Approved only", "Pull only translations that were approved"), settings.ApprovedOnly);
            settings.ApiUrl = EditorGUILayout.TextField("API address", settings.ApiUrl);
            if (EditorGUI.EndChangeCheck())
            {
                settings.Save();
            }
        }

        async void Run(Func<StringTableSync, Task<string>> action)
        {
            running = new CancellationTokenSource();
            try
            {
                using (var client = new HyperlocaliseClient(HyperlocaliseSettings.ApiKey, HyperlocaliseSettings.instance.ApiUrl))
                {
                    status = await action(new StringTableSync(client, HyperlocaliseSettings.instance, Show));
                    statusType = MessageType.Info;
                }
            }
            catch (OperationCanceledException) when (running.IsCancellationRequested)
            {
                status = "Cancelled.";
                statusType = MessageType.None;
            }
            catch (OperationCanceledException)
            {
                status = "Hyperlocalise took too long to answer. Try again.";
                statusType = MessageType.Error;
            }
            catch (Exception error)
            {
                // The window shows the message; the console keeps where it came from.
                Debug.LogException(error);
                status = error.Message;
                statusType = MessageType.Error;
            }
            finally
            {
                running.Dispose();
                running = null;
                Repaint();
            }
        }

        void Show(string text, float value)
        {
            status = text;
            share = value;
            Repaint();
        }
    }
}
