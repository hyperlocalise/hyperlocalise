using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Hyperlocalise.Editor
{
    /// <summary>A request Hyperlocalise refused, with its own code and message.</summary>
    public sealed class HyperlocaliseException : Exception
    {
        public string Code { get; }

        public HyperlocaliseException(string code, string message)
            : base(message)
        {
            Code = code;
        }
    }

    public sealed class HyperlocaliseProject
    {
        [JsonProperty("name")] public string Name;
        [JsonProperty("source")] public string Source;
        [JsonProperty("sourceLocale")] public string SourceLocale;
        [JsonProperty("targetLocales")] public List<string> TargetLocales = new List<string>();
        [JsonProperty("localeCodeMapping")] public Dictionary<string, string> LocaleCodeMapping = new Dictionary<string, string>();
    }

    /// <summary>The parts of the Hyperlocalise public API the plugin uses.</summary>
    public sealed class HyperlocaliseClient : IDisposable
    {
        public const string DefaultBaseUrl = "https://public-api.hyperlocalise.com";
        const int Attempts = 4;

        readonly HttpClient http;
        readonly string baseUrl;
        readonly TimeSpan longestWait;

        public HyperlocaliseClient(string apiKey, string baseUrl = DefaultBaseUrl, TimeSpan? longestWait = null)
        {
            if (string.IsNullOrWhiteSpace(apiKey))
            {
                throw new ArgumentException("Enter an API key first.");
            }
            if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var uri)
                || (uri.Scheme != Uri.UriSchemeHttps && !uri.IsLoopback))
            {
                // The key would be readable on the way.
                throw new ArgumentException("The API address must start with https://.");
            }
            this.baseUrl = baseUrl.TrimEnd('/');
            this.longestWait = longestWait ?? TimeSpan.FromSeconds(60);
            // A redirect to another host would take the key along.
            http = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromMinutes(2) };
            http.DefaultRequestHeaders.Add("x-api-key", apiKey.Trim());
            http.DefaultRequestHeaders.UserAgent.ParseAdd("hyperlocalise-unity");
        }

        public void Dispose() => http.Dispose();

        public async Task<HyperlocaliseProject> GetProject(string projectId, CancellationToken cancel)
        {
            var body = await Send(() => new HttpRequestMessage(HttpMethod.Get, Url(projectId, "")), cancel);
            return JObject.Parse(body)["project"].ToObject<HyperlocaliseProject>();
        }

        public Task UploadSource(string projectId, string sourcePath, byte[] file, CancellationToken cancel)
        {
            // The key makes a retry record the same version instead of a second one.
            var idempotencyKey = Guid.NewGuid().ToString();
            return Send(() =>
            {
                var request = Form(baseUrl + "/v1/files", sourcePath, file, ("projectId", projectId), ("sourcePath", sourcePath));
                request.Headers.Add("Idempotency-Key", idempotencyKey);
                return request;
            }, cancel);
        }

        /// <summary>Sends translations that are already in Unity. They are saved for review.</summary>
        public Task UploadTranslations(string projectId, string sourcePath, string locale, byte[] file, CancellationToken cancel) =>
            Send(() => Form(Url(projectId, "/translations/imports"), sourcePath, file, ("sourcePath", sourcePath), ("locale", locale)), cancel);

        /// <summary>
        /// The texts that have a translation, by key, or null when the file is not in the project.
        /// Texts without one are left out, never filled with source text.
        /// </summary>
        public async Task<Dictionary<string, string>> DownloadTranslations(
            string projectId, string sourcePath, string locale, bool approvedOnly, CancellationToken cancel)
        {
            var url = Url(projectId, "/translations/download")
                + "?sourcePath=" + Uri.EscapeDataString(sourcePath)
                + "&locale=" + Uri.EscapeDataString(locale)
                + "&skipUntranslatedStrings=true&skipUntranslatedFiles=true"
                + "&approvedOnly=" + (approvedOnly ? "true" : "false");
            try
            {
                return Catalog.Read(await Send(() => new HttpRequestMessage(HttpMethod.Get, url), cancel));
            }
            catch (HyperlocaliseException error) when (error.Code == "file_untranslated" || error.Code == "translations_not_found")
            {
                return new Dictionary<string, string>();
            }
            catch (HyperlocaliseException error) when (error.Code == "source_file_not_found")
            {
                return null;
            }
        }

        string Url(string projectId, string path) => baseUrl + "/v1/projects/" + Uri.EscapeDataString(projectId) + path;

        static HttpRequestMessage Form(string url, string sourcePath, byte[] file, params (string Name, string Value)[] fields)
        {
            var form = new MultipartFormDataContent();
            foreach (var (name, value) in fields)
            {
                form.Add(new StringContent(value), "\"" + name + "\"");
            }
            // A plain name: a header can't hold every character a table's name can.
            form.Add(new ByteArrayContent(file), "\"file\"", "\"strings.json\"");
            return new HttpRequestMessage(HttpMethod.Post, url) { Content = form };
        }

        async Task<string> Send(Func<HttpRequestMessage> create, CancellationToken cancel)
        {
            for (var attempt = 1; ; attempt++)
            {
                using (var request = create())
                using (var response = await http.SendAsync(request, cancel))
                {
                    var body = await response.Content.ReadAsStringAsync();
                    if (response.IsSuccessStatusCode)
                    {
                        return body;
                    }
                    var status = (int)response.StatusCode;
                    // 429 and 503 say that nothing was done yet.
                    if ((status != 429 && status != 503) || attempt == Attempts)
                    {
                        throw Error(response.StatusCode, body);
                    }
                    var wait = response.Headers.RetryAfter?.Delta ?? TimeSpan.FromSeconds(attempt * 2);
                    await Task.Delay(wait < longestWait ? wait : longestWait, cancel);
                }
            }
        }

        static HyperlocaliseException Error(HttpStatusCode status, string body)
        {
            string code = null, message = null;
            try
            {
                var error = JObject.Parse(body);
                code = (string)error["error"];
                message = (string)error["message"];
            }
            catch (Exception)
            {
                // A proxy's own error page is not JSON.
            }
            switch (status)
            {
                case HttpStatusCode.Unauthorized:
                    message = "Hyperlocalise does not know this API key. Create one in your workspace settings.";
                    break;
                case HttpStatusCode.NotFound when code == null || code == "project_not_found":
                    message = "Project not found. Check the project ID, and that your API key can open the project.";
                    break;
            }
            return new HyperlocaliseException(code ?? "http_" + (int)status, message ?? $"Hyperlocalise answered with error {(int)status}.");
        }
    }
}
