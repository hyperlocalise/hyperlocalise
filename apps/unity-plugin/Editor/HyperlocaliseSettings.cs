using System;
using UnityEditor;
using UnityEngine;

namespace Hyperlocalise.Editor
{
    /// <summary>
    /// The settings a team shares, in ProjectSettings/HyperlocaliseSettings.asset. The API key is
    /// not one of them: it stays on each person's computer.
    /// </summary>
    [FilePath("ProjectSettings/HyperlocaliseSettings.asset", FilePathAttribute.Location.ProjectFolder)]
    public sealed class HyperlocaliseSettings : ScriptableSingleton<HyperlocaliseSettings>
    {
        const string ApiKeyVariable = "HYPERLOCALISE_API_KEY";
        const string ApiKeyPreference = "Hyperlocalise.ApiKey";

        [SerializeField] string projectId = "";
        [SerializeField] string folder = "Unity";
        [SerializeField] bool approvedOnly = true;
        [SerializeField] string apiUrl = HyperlocaliseClient.DefaultBaseUrl;

        public string ProjectId { get => projectId; set => projectId = value.Trim(); }
        public string Folder { get => folder; set => folder = value; }
        public bool ApprovedOnly { get => approvedOnly; set => approvedOnly = value; }
        public string ApiUrl { get => apiUrl; set => apiUrl = value.Trim(); }

        public static bool ApiKeyIsFromEnvironment =>
            !string.IsNullOrEmpty(Environment.GetEnvironmentVariable(ApiKeyVariable));

        public static string ApiKey
        {
            get => ApiKeyIsFromEnvironment
                ? Environment.GetEnvironmentVariable(ApiKeyVariable)
                : EditorPrefs.GetString(ApiKeyPreference, "");
            set => EditorPrefs.SetString(ApiKeyPreference, value.Trim());
        }

        public void Save() => Save(true);
    }
}
