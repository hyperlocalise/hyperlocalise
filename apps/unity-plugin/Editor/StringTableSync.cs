using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using UnityEditor;
using UnityEditor.Localization;
using UnityEngine.Localization;
using UnityEngine.Localization.Metadata;
using UnityEngine.Localization.Tables;

namespace Hyperlocalise.Editor
{
    /// <summary>Moves texts between Unity's String Tables and a Hyperlocalise project.</summary>
    public sealed class StringTableSync
    {
        readonly HyperlocaliseClient client;
        readonly HyperlocaliseSettings settings;
        readonly Action<string, float> progress;

        HyperlocaliseProject project;
        LocaleIdentifier source;
        List<(string Project, LocaleIdentifier Unity)> targets;
        List<string> missingLocales;

        public StringTableSync(HyperlocaliseClient client, HyperlocaliseSettings settings, Action<string, float> progress)
        {
            this.client = client;
            this.settings = settings;
            this.progress = progress;
        }

        /// <summary>Sends the source text of every collection.</summary>
        public async Task<string> Push(CancellationToken cancel)
        {
            await Prepare(cancel);
            var collections = Collections();
            var texts = 0;
            var files = 0;
            for (var i = 0; i < collections.Count; i++)
            {
                progress(collections[i].TableCollectionName, (float)i / collections.Count);
                var entries = Entries(collections[i], source);
                if (entries.Count == 0)
                {
                    continue;
                }
                await client.UploadSource(settings.ProjectId, SourcePath(collections[i]), Catalog.Write(entries), cancel);
                texts += entries.Count;
                files++;
            }
            return files == 0
                ? $"No String Table has text in {source.Code}, the source language of {project.Name}."
                : $"Sent {texts} texts from {files} tables to {project.Name}.";
        }

        /// <summary>Sends the translations Unity already has, for a project that starts with some.</summary>
        public async Task<string> PushTranslations(CancellationToken cancel)
        {
            await Prepare(cancel);
            var work = Work();
            var texts = 0;
            for (var i = 0; i < work.Count; i++)
            {
                var (collection, locale, unity) = work[i];
                progress($"{collection.TableCollectionName} ({unity.Code})", (float)i / work.Count);
                var entries = Entries(collection, unity);
                if (entries.Count == 0)
                {
                    continue;
                }
                await client.UploadTranslations(settings.ProjectId, SourcePath(collection), locale, Catalog.Write(entries), cancel);
                texts += entries.Count;
            }
            return $"Sent {texts} translations to {project.Name}. They are imported in the next minutes, for review." + MissingLocales();
        }

        /// <summary>
        /// Writes translations into the tables. Nothing is written until every download has
        /// worked, so a lost connection does not leave half of the languages updated.
        /// </summary>
        public async Task<string> Pull(CancellationToken cancel)
        {
            await Prepare(cancel);
            var work = Work();
            var downloads = new List<(StringTableCollection Collection, LocaleIdentifier Locale, Dictionary<string, string> Texts)>();
            var notPushed = new List<string>();
            for (var i = 0; i < work.Count; i++)
            {
                var (collection, locale, unity) = work[i];
                progress($"{collection.TableCollectionName} ({unity.Code})", (float)i / work.Count);
                var texts = await client.DownloadTranslations(settings.ProjectId, SourcePath(collection), locale, settings.ApprovedOnly, cancel);
                if (texts != null)
                {
                    downloads.Add((collection, unity, texts));
                }
                else if (!notPushed.Contains(collection.TableCollectionName))
                {
                    notPushed.Add(collection.TableCollectionName);
                }
            }
            cancel.ThrowIfCancellationRequested();

            var changed = downloads.Sum(download => Write(download.Collection, download.Locale, download.Texts));
            AssetDatabase.SaveAssets();

            var result = changed == 0 ? "Every translation is up to date." : $"Updated {changed} translations.";
            if (notPushed.Count > 0)
            {
                result += $" Not in {project.Name} yet, so push them first: {string.Join(", ", notPushed)}.";
            }
            return result + MissingLocales();
        }

        async Task Prepare(CancellationToken cancel)
        {
            progress("Reading the project", 0);
            project = await client.GetProject(settings.ProjectId, cancel);
            if (project.Source != "native")
            {
                throw new InvalidOperationException($"{project.Name} is connected to another TMS. Choose a project that keeps its files in Hyperlocalise.");
            }
            var codes = LocalizationEditorSettings.GetLocales().Select(locale => locale.Identifier.Code).ToList();
            var sourceCode = string.IsNullOrEmpty(project.SourceLocale)
                ? null
                : LocaleMatcher.Find(project.SourceLocale, new[] { project.SourceLocale }, codes, project.LocaleCodeMapping);
            if (sourceCode == null)
            {
                throw new InvalidOperationException($"Unity has no locale for {project.SourceLocale}, the source language of {project.Name}. Add it in the Localization settings.");
            }
            source = new LocaleIdentifier(sourceCode);
            targets = new List<(string, LocaleIdentifier)>();
            missingLocales = new List<string>();
            foreach (var locale in project.TargetLocales)
            {
                var code = LocaleMatcher.Find(locale, project.TargetLocales, codes, project.LocaleCodeMapping);
                // The source table is never written, even when a target such as en-GB falls back to it.
                if (code == null || code == sourceCode)
                {
                    missingLocales.Add(locale);
                }
                else
                {
                    targets.Add((locale, new LocaleIdentifier(code)));
                }
            }
        }

        static List<StringTableCollection> Collections() =>
            LocalizationEditorSettings.GetStringTableCollections()
                .OrderBy(collection => collection.TableCollectionName, StringComparer.Ordinal)
                .ToList();

        List<(StringTableCollection Collection, string Project, LocaleIdentifier Unity)> Work() =>
            (from collection in Collections() from target in targets select (collection, target.Project, target.Unity)).ToList();

        string SourcePath(StringTableCollection collection) => Catalog.SourcePath(settings.Folder, collection.TableCollectionName);

        string MissingLocales() => missingLocales.Count == 0
            ? ""
            : $" Unity has no locale for: {string.Join(", ", missingLocales)}.";

        static List<CatalogEntry> Entries(StringTableCollection collection, LocaleIdentifier locale)
        {
            var entries = new List<CatalogEntry>();
            var table = collection.GetTable(locale) as StringTable;
            if (table == null)
            {
                return entries;
            }
            foreach (var shared in collection.SharedData.Entries)
            {
                var entry = table.GetEntry(shared.Id);
                if (entry == null || string.IsNullOrWhiteSpace(entry.Value))
                {
                    continue;
                }
                var comments = shared.Metadata.GetMetadatas<Comment>().Concat(entry.GetMetadatas<Comment>());
                entries.Add(new CatalogEntry
                {
                    Key = shared.Key,
                    Text = entry.Value,
                    Context = Catalog.Context(comments.Select(comment => comment.CommentText), entry.IsSmart),
                });
            }
            return entries;
        }

        int Write(StringTableCollection collection, LocaleIdentifier locale, Dictionary<string, string> texts)
        {
            if (texts.Count == 0)
            {
                return 0;
            }
            var sourceTable = collection.GetTable(source) as StringTable;
            var table = collection.GetTable(locale) as StringTable ?? collection.AddNewTable(locale) as StringTable;
            Undo.RecordObject(table, "Pull translations");
            var changed = 0;
            foreach (var pair in texts)
            {
                var shared = collection.SharedData.GetEntry(pair.Key);
                if (shared == null)
                {
                    // Removed in Unity since the last push.
                    continue;
                }
                var isSmart = sourceTable?.GetEntry(shared.Id)?.IsSmart ?? false;
                var entry = table.GetEntry(shared.Id);
                if (entry != null && entry.Value == pair.Value && entry.IsSmart == isSmart)
                {
                    continue;
                }
                entry = table.AddEntry(shared.Id, pair.Value);
                entry.IsSmart = isSmart;
                changed++;
            }
            if (changed > 0)
            {
                EditorUtility.SetDirty(table);
                // Smart String tags are kept in the shared data too.
                EditorUtility.SetDirty(collection.SharedData);
            }
            return changed;
        }
    }
}
