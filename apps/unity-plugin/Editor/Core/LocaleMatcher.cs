using System;
using System.Collections.Generic;
using System.Linq;

namespace Hyperlocalise.Editor
{
    /// <summary>Finds the Unity locale for a language of the Hyperlocalise project.</summary>
    public static class LocaleMatcher
    {
        /// <summary>
        /// The code in <paramref name="unityCodes"/> for <paramref name="projectLocale"/>, or null.
        /// The project's own code mapping wins, then the same code, then the same language when
        /// both sides have it once, such as fr and fr-FR.
        /// </summary>
        public static string Find(
            string projectLocale,
            IReadOnlyCollection<string> projectLocales,
            IReadOnlyCollection<string> unityCodes,
            IReadOnlyDictionary<string, string> codeMapping = null)
        {
            if (codeMapping != null && codeMapping.TryGetValue(projectLocale, out var mapped))
            {
                var match = unityCodes.FirstOrDefault(code => Same(code, mapped));
                if (match != null)
                {
                    return match;
                }
            }
            var exact = unityCodes.FirstOrDefault(code => Same(code, projectLocale));
            if (exact != null)
            {
                return exact;
            }
            var language = Language(projectLocale);
            var candidates = unityCodes.Where(code => Language(code) == language).ToList();
            var alone = projectLocales.Count(locale => Language(locale) == language) == 1;
            // A script says more than a region: zh-Hant is not zh-Hans.
            return alone && candidates.Count == 1 && Script(candidates[0]) == Script(projectLocale)
                ? candidates[0]
                : null;
        }

        static string Normalize(string code) => code.Trim().Replace('_', '-').ToLowerInvariant();

        static bool Same(string first, string second) => Normalize(first) == Normalize(second);

        static string Language(string code) => Normalize(code).Split('-')[0];

        static string Script(string code)
        {
            var parts = Normalize(code).Split('-');
            if (parts[0] == "zh")
            {
                // Chinese is written in two scripts, and a region alone also says which.
                if (parts.Contains("hant") || parts.Contains("tw") || parts.Contains("hk") || parts.Contains("mo"))
                {
                    return "hant";
                }
                return "hans";
            }
            return parts.FirstOrDefault(part => part.Length == 4 && part.All(char.IsLetter)) ?? "";
        }
    }
}
