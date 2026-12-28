using System;
using System.Collections.Generic;
using System.Text;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Hyperlocalise.Editor
{
    /// <summary>One text of a String Table.</summary>
    public sealed class CatalogEntry
    {
        public string Key;
        public string Text;

        /// <summary>What translators see next to the text.</summary>
        public string Context;
    }

    /// <summary>
    /// The file a String Table Collection is in Hyperlocalise: JSON with a text and a description
    /// for each key. Unlike CSV, this format can leave untranslated texts out of a download, so
    /// source text never lands in a table of another language.
    /// </summary>
    public static class Catalog
    {
        public static byte[] Write(IEnumerable<CatalogEntry> entries)
        {
            var root = new JObject();
            foreach (var entry in entries)
            {
                var message = new JObject { ["defaultMessage"] = entry.Text };
                if (!string.IsNullOrWhiteSpace(entry.Context))
                {
                    message["description"] = entry.Context.Trim();
                }
                root[entry.Key] = message;
            }
            return new UTF8Encoding(false).GetBytes(root.ToString(Formatting.Indented) + "\n");
        }

        public static Dictionary<string, string> Read(string json)
        {
            // Dates stay as they are written.
            var root = JsonConvert.DeserializeObject<JObject>(
                json, new JsonSerializerSettings { DateParseHandling = DateParseHandling.None });
            var texts = new Dictionary<string, string>(StringComparer.Ordinal);
            if (root == null)
            {
                return texts;
            }
            foreach (var property in root.Properties())
            {
                var text = (property.Value as JObject)?["defaultMessage"];
                if (text == null || text.Type != JTokenType.String)
                {
                    throw new FormatException($"\"{property.Name}\" has no text in the downloaded file.");
                }
                texts[property.Name] = (string)text;
            }
            return texts;
        }

        /// <summary>The path of a collection in the project, such as Unity/Shop.json.</summary>
        public static string SourcePath(string folder, string collection)
        {
            var name = collection.Replace('/', '-').Replace('\\', '-').Trim();
            var prefix = (folder ?? "").Replace('\\', '/').Trim().Trim('/');
            return (prefix.Length == 0 ? "" : prefix + "/") + name + ".json";
        }

        /// <summary>The context of a text: its comments, and how to treat Unity's plural syntax.</summary>
        public static string Context(IEnumerable<string> comments, bool isSmart)
        {
            var lines = new List<string>();
            foreach (var comment in comments)
            {
                if (!string.IsNullOrWhiteSpace(comment) && !lines.Contains(comment.Trim()))
                {
                    lines.Add(comment.Trim());
                }
            }
            if (isSmart)
            {
                lines.Add("Unity Smart String: keep the names in braces. In {0:plural:item|items}, "
                    + "write one text for each plural form of the target language, separated by |.");
            }
            return string.Join("\n", lines);
        }
    }
}
