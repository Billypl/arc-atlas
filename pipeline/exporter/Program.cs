// Game asset exporter for the loot map.
//   dotnet run --project ../exporter -- textures [regex] [outDir]   in-game map textures → WebP + materials.json
//   dotnet run --project ../exporter -- meshes <listFile> <outDir>   static meshes (LOD0) + base-colour textures for 3D renders
//   dotnet run --project ../exporter -- json <package>               dump a package's exports as JSON
//   dotnet run --project ../exporter -- items [outFile] [iconDir]    items: socket placement, name keys, icons (search by item)
//   dotnet run --project ../exporter -- raw <path> <outFile>         a file as stored (e.g. PioneerGame/Config/DefaultEngine.ini)
//   dotnet run --project ../exporter -- sockets <listFile> <outFile> static mesh sockets per mesh (thumbnail part placement)
//   dotnet run --project ../exporter -- masks [outFile]              where each level image has a drawn plan (cache/level-masks.json)
// AES key, .usmap and Oodle/Zlib libraries come from ARC_KEYS, game paks from ARC_PAKS. Both default to the frozen
// copy of build 26619995 (/mnt/d/ArcRaiders-backup/build-26619995), so a game update does not change the data under us.
using System.Text.RegularExpressions;
using CUE4Parse.Compression;
using CUE4Parse.Encryption.Aes;
using CUE4Parse.GameTypes.Theia.FileProvider;
using CUE4Parse.MappingsProvider.Usmap;
using CUE4Parse.UE4.Assets.Exports.Material;
using CUE4Parse.UE4.Assets.Exports.Texture;
using CUE4Parse.UE4.Objects.Core.Misc;
using CUE4Parse.UE4.Versions;
using CUE4Parse_Conversion.Options;
using CUE4Parse_Conversion.Textures;
using SkiaSharp;

var repo = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../maps"));
if (args.ElementAtOrDefault(0) == "masks") { LevelMasks.Run(repo, args.ElementAtOrDefault(1)); return; }  // no game files needed
var keys = Environment.GetEnvironmentVariable("ARC_KEYS") ?? "/mnt/d/ArcRaiders-backup/build-26619995/keys";
var paks = Environment.GetEnvironmentVariable("ARC_PAKS") ?? "/mnt/d/ArcRaiders-backup/build-26619995/Paks";

await OodleHelper.InitializeAsync(Path.Combine(keys, OodleHelper.OodleFileName));
await ZlibHelper.InitializeAsync(Path.Combine(keys, ZlibHelper.DllName));

var provider = new TheiaFileProvider(paks, SearchOption.TopDirectoryOnly, new VersionContainer(EGame.GAME_ArcRaiders), StringComparer.OrdinalIgnoreCase);
provider.MappingsContainer = new FileUsmapTypeMappingsProvider(Path.Combine(keys, "ArcRaiders.usmap"));
provider.Initialize();
var key = File.ReadAllText(Path.Combine(keys, "aes.txt")).Trim();
if (!key.StartsWith("0x")) key = "0x" + key;
provider.SubmitKey(new FGuid(), new FAesKey(key));

var mode = args.ElementAtOrDefault(0) ?? "textures";
if (mode == "meshes") { MeshExport.Run(provider, args[1], args[2]); return; }
if (mode == "retex") { Tex.Again(provider, args[1], args[2], int.Parse(args[3]), int.Parse(args[4])); return; }  // export textures again
if (mode == "landscape") { LandscapeExport.Run(provider, args[1], args[2]); return; }
if (mode == "matparams") { MatParamsExport.Run(provider, args[1], args[2]); return; }  // decal / emissive-mask parameters
if (mode == "texarray") { TexArrayExport.Run(provider, args[1], args[2]); return; }  // texture array → one WebP per slice
if (mode == "sockets")  // sockets <listFile> <outFile>: static mesh sockets (where blueprint parts attach) per mesh
{
    var res = new Dictionary<string, object>();
    foreach (var path in File.ReadAllLines(args[1]).Select(l => l.Trim()).Where(l => l.Length > 0))
    {
        try { res[path] = provider.LoadPackage(path).GetExports().Where(e => e.ExportType.Contains("Socket")).ToList(); }
        catch (Exception e) { Console.Error.WriteLine($"{path}: {e.Message}"); }
    }
    File.WriteAllText(args[2], Newtonsoft.Json.JsonConvert.SerializeObject(res));
    Console.Error.WriteLine($"sockets: {res.Count} meshes");
    return;
}
if (mode == "items") { ItemsExport.Run(provider, repo, args.ElementAtOrDefault(1), args.ElementAtOrDefault(2)); return; }
if (mode == "raw")  // raw <path> <outFile>: a file's bytes as stored in the paks (config .ini, .json …)
{
    File.WriteAllBytes(args[2], provider.SaveAsset(args[1]));
    return;
}
if (mode == "json")  // json <package path> → raw exports as JSON on stdout (for inspecting assets)
{
    Console.WriteLine(Newtonsoft.Json.JsonConvert.SerializeObject(provider.LoadPackage(args[1]).GetExports(), Newtonsoft.Json.Formatting.Indented));
    return;
}

var rx = new Regex(args.ElementAtOrDefault(1) ?? @"UI/Ingame/HUD/Map/Assets/T_InGameMap_[^/]+\.uasset$", RegexOptions.IgnoreCase);
var outDir = args.ElementAtOrDefault(2) ?? Path.Combine(repo, "public/maps");
Directory.CreateDirectory(outDir);
var opts = new ExportOptions(); // PNG by default
int ok = 0;
foreach (var k in provider.Files.Keys.Where(k => rx.IsMatch(k) && k.EndsWith(".uasset")).Distinct().OrderBy(k => k))
{
    try
    {
        var tex = provider.LoadPackage(k).GetExports().OfType<UTexture2D>().FirstOrDefault();
        var img = tex?.Decode(opts);
        if (img is null) { Console.Error.WriteLine($"{k}: no texture"); continue; }
        // CUE4Parse PNGs are ~30 MB at 4096²; WebP for the browser (a few MB)
        var dst = Path.Combine(outDir, Path.GetFileNameWithoutExtension(k) + ".webp");
        using var bmp = Tex.Decode(img.Encode(opts, out _));
        using var webp = bmp.Encode(SKEncodedImageFormat.Webp, 88);
        File.WriteAllBytes(dst, webp.ToArray());
        Console.WriteLine($"{dst} {img.Width}x{img.Height}");
        ok++;
    }
    catch (Exception e) { Console.Error.WriteLine($"{k}: {e.Message}"); }
}
Console.Error.WriteLine($"saved {ok}");

// Map materials: which texture is the main / underground layer and where it sits in the world square
// (MapOuter / UndergroundOuter = x, y, width, height in UV of the DA_*_MapWidgetMetaData square).
var meta = new Dictionary<string, object>();
foreach (var k in provider.Files.Keys.Where(k => Regex.IsMatch(k, @"HUD/Map/MI_UI_InGameMap_[^/]+\.uasset$")).OrderBy(k => k))
{
    var mi = provider.LoadPackage(k).GetExports().OfType<UMaterialInstanceConstant>().FirstOrDefault();
    if (mi is null) continue;
    string? Tex(string n) => mi.TextureParameterValues.FirstOrDefault(p => p.ParameterInfo.Name.Text == n)?.ParameterValue.ResolvedObject?.Name.Text;
    float[]? Rect(string n) => mi.VectorParameterValues.FirstOrDefault(p => p.ParameterInfo.Name.Text == n)?.ParameterValue is { } c ? new[] { c.R, c.G, c.B, c.A } : null;
    meta[mi.Name] = new Dictionary<string, object?>
    {
        ["map"] = Tex("MapTexture"), ["mapRect"] = Rect("MapOuter") ?? new[] { 0f, 0f, 1f, 1f },
        ["underground"] = Tex("UndergroundTexture"), ["undergroundRect"] = Rect("UndergroundOuter"),
    };
}
File.WriteAllText(Path.Combine(outDir, "materials.json"), Newtonsoft.Json.JsonConvert.SerializeObject(meta, Newtonsoft.Json.Formatting.Indented));
Console.Error.WriteLine($"materials: {meta.Count}");
