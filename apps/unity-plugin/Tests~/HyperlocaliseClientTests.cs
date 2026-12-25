using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Hyperlocalise.Editor;
using Xunit;

/// <summary>The real client against a server on this computer.</summary>
public sealed class HyperlocaliseClientTests : IDisposable
{
    readonly HttpListener server = new HttpListener();
    readonly List<(string Line, string Body, string Key, string Idempotency)> requests = new();
    readonly Queue<(int Status, string Body)> answers = new();
    readonly HyperlocaliseClient client;

    public HyperlocaliseClientTests()
    {
        var probe = new TcpListener(IPAddress.Loopback, 0);
        probe.Start();
        var port = ((IPEndPoint)probe.LocalEndpoint).Port;
        probe.Stop();
        server.Prefixes.Add($"http://localhost:{port}/");
        server.Start();
        _ = Serve();
        client = new HyperlocaliseClient(" key ", $"http://localhost:{port}/", TimeSpan.FromMilliseconds(10));
    }

    public void Dispose()
    {
        client.Dispose();
        server.Close();
    }

    async Task Serve()
    {
        while (server.IsListening)
        {
            HttpListenerContext context;
            try
            {
                context = await server.GetContextAsync();
            }
            catch (Exception) when (!server.IsListening)
            {
                return;
            }
            var request = context.Request;
            using (var reader = new StreamReader(request.InputStream, Encoding.UTF8))
            {
                requests.Add(($"{request.HttpMethod} {request.RawUrl}", await reader.ReadToEndAsync(),
                    request.Headers["x-api-key"], request.Headers["Idempotency-Key"]));
            }
            var (status, body) = answers.Dequeue();
            context.Response.StatusCode = status;
            if (status == 302)
            {
                context.Response.RedirectLocation = "/elsewhere";
            }
            var bytes = Encoding.UTF8.GetBytes(body);
            await context.Response.OutputStream.WriteAsync(bytes);
            context.Response.Close();
        }
    }

    [Fact]
    public async Task ReadsTheProject()
    {
        answers.Enqueue((200, "{\"project\":{\"name\":\"Game\",\"source\":\"native\",\"sourceLocale\":\"en-US\",\"targetLocales\":[\"fr\"],\"localeCodeMapping\":{\"fr\":\"fr-FR\"}}}"));
        var project = await client.GetProject("p/1", CancellationToken.None);
        Assert.Equal("Game", project.Name);
        Assert.Equal(new[] { "fr" }, project.TargetLocales);
        Assert.Equal("fr-FR", project.LocaleCodeMapping["fr"]);
        Assert.Equal("GET /v1/projects/p%2F1", requests[0].Line);
        Assert.Equal("key", requests[0].Key);
    }

    [Fact]
    public async Task ARetriedUploadIsTheSameUpload()
    {
        answers.Enqueue((429, "{\"error\":\"rate_limited\",\"message\":\"Wait\"}"));
        answers.Enqueue((201, "{}"));
        await client.UploadSource("p1", "Unity/Läden.json", Encoding.UTF8.GetBytes("{\"a\":1}"), CancellationToken.None);
        Assert.Equal(2, requests.Count);
        Assert.NotNull(requests[0].Idempotency);
        Assert.Equal(requests[0].Idempotency, requests[1].Idempotency);
        Assert.Equal("POST /v1/files", requests[1].Line);
        Assert.Contains("name=\"sourcePath\"\r\n\r\nUnity/Läden.json", requests[1].Body);
        Assert.Contains("name=\"file\"; filename=\"strings.json\"", requests[1].Body);
        Assert.Contains("{\"a\":1}", requests[1].Body);
    }

    [Fact]
    public async Task DownloadsOnlyTranslatedTexts()
    {
        answers.Enqueue((200, "{\"hello\":{\"defaultMessage\":\"Hallo\"}}"));
        var texts = await client.DownloadTranslations("p1", "Unity/My Shop.json", "de", true, CancellationToken.None);
        Assert.Equal(new Dictionary<string, string> { ["hello"] = "Hallo" }, texts);
        Assert.Equal(
            "GET /v1/projects/p1/translations/download?sourcePath=Unity%2FMy%20Shop.json&locale=de&skipUntranslatedStrings=true&skipUntranslatedFiles=true&approvedOnly=true",
            requests[0].Line);
    }

    [Fact]
    public async Task TellsAnUntranslatedFileFromAMissingOne()
    {
        answers.Enqueue((404, "{\"error\":\"file_untranslated\",\"message\":\"x\"}"));
        answers.Enqueue((404, "{\"error\":\"source_file_not_found\",\"message\":\"x\"}"));
        Assert.Empty(await client.DownloadTranslations("p1", "a.json", "de", false, CancellationToken.None));
        Assert.Null(await client.DownloadTranslations("p1", "a.json", "de", false, CancellationToken.None));
    }

    [Theory]
    [InlineData(401, "{\"error\":\"unauthorized\",\"message\":\"x\"}", "does not know this API key")]
    [InlineData(404, "{\"error\":\"project_not_found\",\"message\":\"x\"}", "Project not found")]
    [InlineData(409, "{\"error\":\"project_archived\",\"message\":\"This project is archived\"}", "This project is archived")]
    [InlineData(502, "<html>Bad gateway</html>", "error 502")]
    [InlineData(302, "", "error 302")]
    public async Task ExplainsARefusal(int status, string body, string message)
    {
        answers.Enqueue((status, body));
        var error = await Assert.ThrowsAsync<HyperlocaliseException>(() => client.GetProject("p1", CancellationToken.None));
        Assert.Contains(message, error.Message);
        Assert.Single(requests);
    }

    [Fact]
    public async Task GivesUpAfterFourTries()
    {
        for (var i = 0; i < 4; i++)
        {
            answers.Enqueue((503, "{\"error\":\"unavailable\",\"message\":\"Try later\"}"));
        }
        var error = await Assert.ThrowsAsync<HyperlocaliseException>(() => client.GetProject("p1", CancellationToken.None));
        Assert.Equal("Try later", error.Message);
        Assert.Equal(4, requests.Count);
    }

    [Fact]
    public void KeepsTheKeyOffPlainHttp()
    {
        Assert.Throws<ArgumentException>(() => new HyperlocaliseClient("key", "http://example.com"));
        Assert.Throws<ArgumentException>(() => new HyperlocaliseClient(" "));
    }
}
