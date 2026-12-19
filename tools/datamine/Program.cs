// Czyta paczki ARC Raiders z dysku (gra nie musi działać) przez CUE4Parse.
//   dotnet run -- list [regex]            ścieżki plików pasujące do wzorca
//   dotnet run -- json <regex> <outDir>   eksport pasujących pakietów do JSON
//   dotnet run -- raw  <regex> <outDir>   pliki nie-pakietowe (ini/json/csv) bajt w bajt
//   dotnet run -- locres <regex> <outDir> tłumaczenia z .locres do JSON {namespace: {key: text}}
//   dotnet run -- skel <regex> <outDir>   geometria modeli ze szkieletem, bez tekstur (SkelExport.cs)
//   dotnet run -- scene <regex> <outDir>  bryły całego poziomu albo blueprintu złożone jak w grze (SceneExport.cs)
// Klucz AES, .usmap i biblioteki Oodle/Zlib: ARC_KEYS, paczki: ARC_PAKS. Domyślnie zamrożona kopia buildu 26619995
// (/mnt/d/ArcRaiders-backup/build-26619995); żeby czytać zainstalowaną grę, ustaw ARC_PAKS na jej Paks i ARC_KEYS=tools/datamine/keys z nowym kluczem.
using System.Text.RegularExpressions;
using CUE4Parse.Compression;
using CUE4Parse.Encryption.Aes;
using CUE4Parse.GameTypes.Theia.FileProvider;
using CUE4Parse.MappingsProvider.Usmap;
using CUE4Parse.UE4.Localization;
using CUE4Parse.UE4.Objects.Core.Misc;
using CUE4Parse.UE4.Readers;
using CUE4Parse.UE4.Versions;
using Newtonsoft.Json;

var here = AppContext.BaseDirectory;
string Root(string p) => Path.GetFullPath(Path.Combine(here, "../../..", p));
var paks = Environment.GetEnvironmentVariable("ARC_PAKS") ?? "/mnt/d/ArcRaiders-backup/build-26619995/Paks";
var keys = Environment.GetEnvironmentVariable("ARC_KEYS") ?? "/mnt/d/ArcRaiders-backup/build-26619995/keys";
string Key(string f) => Path.Combine(Path.GetFullPath(keys), f);

await OodleHelper.InitializeAsync(Key(OodleHelper.OodleFileName));
await ZlibHelper.InitializeAsync(Key(ZlibHelper.DllName));

var provider = new TheiaFileProvider(paks, SearchOption.TopDirectoryOnly, new VersionContainer(EGame.GAME_ArcRaiders), StringComparer.OrdinalIgnoreCase);
provider.MappingsContainer = new FileUsmapTypeMappingsProvider(Key("ArcRaiders.usmap"));
provider.ReadScriptData = true; // bytecode funkcji blueprintów (np. ModifyWeaponAttributes amplifikacji)
provider.Initialize();
var key = File.ReadAllText(Key("aes.txt")).Trim();
if (!key.StartsWith("0x")) key = "0x" + key;
var n = provider.SubmitKey(new FGuid(), new FAesKey(key));
Console.Error.WriteLine($"mounted {n} archives, {provider.Files.Count} files");

var mode = args.ElementAtOrDefault(0) ?? "list";
// "@plik" = lista dokładnych ścieżek (po jednej w linii) zamiast regexu
var pat = args.ElementAtOrDefault(1) ?? ".";
List<string> hits;
if (pat.StartsWith("@"))
{
    var want = File.ReadAllLines(pat[1..]).Select(l => l.Trim()).Where(l => l.Length > 0).ToHashSet(StringComparer.OrdinalIgnoreCase);
    hits = provider.Files.Keys.Where(want.Contains).OrderBy(k => k).ToList();
}
else
{
    var rx = new Regex(pat, RegexOptions.IgnoreCase);
    hits = provider.Files.Keys.Where(k => rx.IsMatch(k)).OrderBy(k => k).ToList();
}
if (mode == "list") { foreach (var k in hits) Console.WriteLine(k); return; }

var outDir = args.ElementAtOrDefault(2) ?? Root("out");
int ok = 0, bad = 0;
if (mode == "scene") { SceneExport.Run(provider, hits, outDir); return; }
if (mode == "skel") { SkelExport.Run(provider, hits, outDir); return; }
if (mode == "raw")
{
    // pliki nie-pakietowe (ini, json, csv) zapisane bajt w bajt
    foreach (var k in hits)
    {
        var dst = Path.Combine(outDir, k);
        Directory.CreateDirectory(Path.GetDirectoryName(dst)!);
        File.WriteAllBytes(dst, provider.SaveAsset(k)); ok++;
    }
    Console.Error.WriteLine($"saved {ok}");
    return;
}
if (mode == "locres")
{
    // .locres -> JSON {namespace: {key: localizedString}}; po jednym pliku na język
    foreach (var k in hits.Where(k => k.EndsWith(".locres")))
    {
        try
        {
            var ar = new FByteArchive(k, provider.SaveAsset(k), provider.Versions);
            var res = new FTextLocalizationResource(ar);
            var map = res.Entries.ToDictionary(
                e => e.Key.Str,
                e => e.Value.ToDictionary(x => x.Key.Str, x => x.Value.LocalizedString));
            var dst = Path.Combine(outDir, Path.ChangeExtension(k, ".json"));
            Directory.CreateDirectory(Path.GetDirectoryName(dst)!);
            File.WriteAllText(dst, JsonConvert.SerializeObject(map, Formatting.Indented)); ok++;
        }
        catch (Exception e) { bad++; Console.Error.WriteLine($"{k}: {e.Message}"); }
    }
    Console.Error.WriteLine($"locres {ok}, failed {bad}");
    return;
}
foreach (var k in hits.Where(k => k.EndsWith(".uasset") || k.EndsWith(".umap")))
{
    try
    {
        var pkg = provider.LoadPackage(k);
        var json = JsonConvert.SerializeObject(pkg.GetExports(), Formatting.Indented);
        var dst = Path.Combine(outDir, Path.ChangeExtension(k, ".json"));
        Directory.CreateDirectory(Path.GetDirectoryName(dst)!);
        File.WriteAllText(dst, json); ok++;
    }
    catch (Exception e) { bad++; Console.Error.WriteLine($"{k}: {e.Message}"); }
}
Console.Error.WriteLine($"exported {ok}, failed {bad}");
