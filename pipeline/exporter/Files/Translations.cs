using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Localization;
using CUE4Parse.UE4.Readers;
using Newtonsoft.Json;

/// Translations: .locres → JSON {namespace: {key: text}}, one file per language.
static class Translations
{
    public static void Run(IFileProvider provider, IEnumerable<string> paths, string outDir)
    {
        int saved = 0, failed = 0;
        foreach (var path in paths.Where(p => p.EndsWith(".locres")))
        {
            try
            {
                var json = JsonConvert.SerializeObject(Read(provider, path), Formatting.Indented);
                File.WriteAllText(PackedFiles.MakePath(outDir, Path.ChangeExtension(path, ".json")), json);
                saved++;
            }
            catch (Exception e)
            {
                failed++;
                Console.Error.WriteLine($"{path}: {e.Message}");
            }
        }
        Console.Error.WriteLine($"locres {saved}, failed {failed}");
    }

    static Dictionary<string, Dictionary<string, string>> Read(IFileProvider provider, string path)
    {
        var archive = new FByteArchive(path, provider.SaveAsset(path), provider.Versions);
        return new FTextLocalizationResource(archive).Entries.ToDictionary(
            space => space.Key.Str,
            space => space.Value.ToDictionary(text => text.Key.Str, text => text.Value.LocalizedString));
    }
}
