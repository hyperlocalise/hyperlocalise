using System;
using System.Text;
using Hyperlocalise.Editor;
using Xunit;

public class CatalogTests
{
    [Fact]
    public void WritesTextsWithTheirContextInOrder()
    {
        var file = Catalog.Write(new[]
        {
            new CatalogEntry { Key = "shop.title", Text = "Shop <color=red>now</color>", Context = "Shown on the button" },
            new CatalogEntry { Key = "date", Text = "2026-12-25T10:00:00Z", Context = "" },
            new CatalogEntry { Key = "a b/\"c\"", Text = "Línea\n2" },
        });
        Assert.Equal(
            "{\n  \"shop.title\": {\n    \"defaultMessage\": \"Shop <color=red>now</color>\",\n    \"description\": \"Shown on the button\"\n  },\n"
            + "  \"date\": {\n    \"defaultMessage\": \"2026-12-25T10:00:00Z\"\n  },\n"
            + "  \"a b/\\\"c\\\"\": {\n    \"defaultMessage\": \"Línea\\n2\"\n  }\n}\n",
            Encoding.UTF8.GetString(file).Replace("\r\n", "\n"));

        var texts = Catalog.Read(Encoding.UTF8.GetString(file));
        Assert.Equal("2026-12-25T10:00:00Z", texts["date"]);
        Assert.Equal("Línea\n2", texts["a b/\"c\""]);
    }

    [Fact]
    public void RefusesAFileInAnotherShape()
    {
        Assert.Empty(Catalog.Read("{}"));
        Assert.Throws<FormatException>(() => Catalog.Read("{\"hello\": \"Hallo\"}"));
    }

    [Theory]
    [InlineData("Unity", "Shop", "Unity/Shop.json")]
    [InlineData(" /game\\text/ ", "UI/Menu", "game/text/UI-Menu.json")]
    [InlineData("", "Shop", "Shop.json")]
    public void NamesTheFile(string folder, string collection, string path) =>
        Assert.Equal(path, Catalog.SourcePath(folder, collection));

    [Fact]
    public void ContextHasEachCommentOnceAndExplainsSmartStrings()
    {
        Assert.Equal("Button", Catalog.Context(new[] { "Button", " ", "Button " }, false));
        Assert.Contains("{0:plural:item|items}", Catalog.Context(new[] { "Button" }, true));
    }
}

public class LocaleMatcherTests
{
    [Theory]
    [InlineData("fr-FR", "fr", "fr,de", "fr")]
    [InlineData("pt-BR", "pt_BR,pt-PT", "pt-br", "pt_BR")]
    [InlineData("fr-CA", "fr", "fr-CA,fr-FR", null)]
    [InlineData("es", "es-ES,es-MX", "es", null)]
    [InlineData("zh-TW", "zh-Hant", "zh-TW", "zh-Hant")]
    [InlineData("zh-Hant", "zh-Hans", "zh-Hant", null)]
    [InlineData("sr-Latn", "sr", "sr-Latn", null)]
    [InlineData("ja", "fr", "ja", null)]
    public void FindsTheLocale(string locale, string unity, string project, string expected) =>
        Assert.Equal(expected, LocaleMatcher.Find(locale, project.Split(','), unity.Split(',')));

    [Fact]
    public void TheProjectsMappingWins()
    {
        var mapping = new System.Collections.Generic.Dictionary<string, string> { ["nb-NO"] = "no" };
        Assert.Equal("no", LocaleMatcher.Find("nb-NO", new[] { "nb-NO" }, new[] { "nb-NO", "no" }, mapping));
    }
}
