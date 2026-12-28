using System.Text.RegularExpressions;
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Material;
using CUE4Parse.UE4.Assets.Exports.Texture;
using CUE4Parse_Conversion.Options;
using CUE4Parse_Conversion.Textures;
using Newtonsoft.Json;
using SkiaSharp;

/// The in-game map images as WebP and materials.json: which image is the main and which the underground layer.
static class MapImages
{
    static readonly ExportOptions Options = new();  // PNG by default
    const string Images = @"UI/Ingame/HUD/Map/Assets/T_InGameMap_[^/]+\.uasset$";
    const string Materials = @"HUD/Map/MI_UI_InGameMap_[^/]+\.uasset$";

    public static void Run(IFileProvider provider, string? pattern, string? outDir)
    {
        outDir ??= Path.Combine(Folders.Maps, "public/maps");
        Directory.CreateDirectory(outDir);
        SaveImages(provider, GameFiles.Select(provider, pattern ?? Images), outDir);
        var materials = ReadMaterials(provider);
        File.WriteAllText(Path.Combine(outDir, "materials.json"), JsonConvert.SerializeObject(materials, Formatting.Indented));
        Console.Error.WriteLine($"materials: {materials.Count}");
    }

    static void SaveImages(IFileProvider provider, IEnumerable<string> paths, string outDir)
    {
        var saved = 0;
        foreach (var path in paths.Where(p => p.EndsWith(".uasset")).Distinct())
        {
            try
            {
                var texture = provider.LoadPackage(path).GetExports().OfType<UTexture2D>().FirstOrDefault();
                using var bitmap = texture?.Decode(Options) is { } image ? Tex.Decode(image.Encode(Options, out _)) : null;
                if (bitmap is null)
                {
                    Console.Error.WriteLine($"{path}: no texture");
                    continue;
                }
                // a PNG of 4096² has about 30 MB; WebP for the browser a few
                var target = Path.Combine(outDir, Path.GetFileNameWithoutExtension(path) + ".webp");
                using var webp = bitmap.Encode(SKEncodedImageFormat.Webp, 88);
                File.WriteAllBytes(target, webp.ToArray());
                Console.WriteLine($"{target} {bitmap.Width}x{bitmap.Height}");
                saved++;
            }
            catch (Exception e)
            {
                Console.Error.WriteLine($"{path}: {e.Message}");
            }
        }
        Console.Error.WriteLine($"saved {saved}");
    }

    /// The images of each map material and where they sit in the world square: MapOuter and UndergroundOuter are
    /// x, y, width, height in UV of the square in DA_*_MapWidgetMetaData.
    static Dictionary<string, object> ReadMaterials(IFileProvider provider)
    {
        var materials = new Dictionary<string, object>();
        foreach (var path in provider.Files.Keys.Where(k => Regex.IsMatch(k, Materials)).OrderBy(k => k))
        {
            var material = provider.LoadPackage(path).GetExports().OfType<UMaterialInstanceConstant>().FirstOrDefault();
            if (material is null) continue;
            materials[material.Name] = new Dictionary<string, object?>
            {
                ["map"] = TextureName(material, "MapTexture"),
                ["mapRect"] = Rectangle(material, "MapOuter") ?? [0f, 0f, 1f, 1f],
                ["underground"] = TextureName(material, "UndergroundTexture"),
                ["undergroundRect"] = Rectangle(material, "UndergroundOuter"),
            };
        }
        return materials;
    }

    static string? TextureName(UMaterialInstanceConstant material, string parameter) =>
        material.TextureParameterValues.FirstOrDefault(p => p.ParameterInfo.Name.Text == parameter)
            ?.ParameterValue.ResolvedObject?.Name.Text;

    static float[]? Rectangle(UMaterialInstanceConstant material, string parameter)
    {
        var value = material.VectorParameterValues.FirstOrDefault(p => p.ParameterInfo.Name.Text == parameter)?.ParameterValue;
        return value is { } v ? [v.R, v.G, v.B, v.A] : null;
    }
}
