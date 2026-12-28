using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Texture;
using SkiaSharp;

/// The tiling ground texture of each terrain paint layer.
sealed class LayerTextures(IFileProvider provider)
{
    // The layer graph lives in the landscape material; this maps the layer names used on the maps to the textures that
    // material references (the first one that exists wins).
    static readonly (string Layer, string[] Textures)[] Known =
    [
        // by name: the layer functions keep no texture references in the cook, only the map's landscape material does
        // Riven Tides
        ("Beach_Grass", ["T_GrassBeach_01_CH"]),
        ("Beach_01", ["T_BeachSand_01_CH"]),
        ("Ocean_Floor", ["T_OceanFloor_01_CH"]),
        ("South_Sand_01_LayerInfo_1", ["T_SandCoastal_01_CH"]),
        ("South_Fine_LayerInfo_2", ["T_SoilTwigs_01_CH"]),
        ("South_Dirt_LayerInfo_2", ["T_SoilSand_01_CH"]),
        ("South_Dunes_LayerInfo_2", ["T_South_Base_Sand_Dunes_05_CR"]),
        // Frozen Trail (Snow_01 and 02 have no texture: plain snow in the renderer; 03 is dark on the map)
        ("Snow_03", ["T_FZT_SnowForestMelted_01_CH"]),
        ("Dirt_01_LayerInfo_1", ["T_FZT_FrozenDirt_01_CH"]),
        ("Grass_01_LayerInfo", ["T_FZT_FrozenGrass_01_CH"]),
        // Blue Gate
        ("BaseMeadow", ["T_TBG_GrassWild_01_CH"]),
        ("ForestLeaves", ["T_TBG_GroundLeaves_01_CH"]),
        ("ForestTwigs", ["T_TBG_ForestTwigs_01_CH"]),
        ("GravelSoil", ["T_TBG_GravelSoil_01_CH"]),
        ("GravelRough", ["T_TBG_RockRough_01_CH"]),
        ("GravelFine", ["T_TBG_RiverPebbles_01_CH"]),
        // Buried City, Spaceport
        ("VolcanicBlack_Coarse", ["T_South_VolcanicBlack_Coarse_01_CH"]),
        ("South_Sand_02", ["T_South_Base_Ground_Sand_02_CH"]),
        ("South_Sand_01", ["T_South_Base_Sand_Dunes_04_CH"]),
        ("VolcanicRed_Coarse", ["T_South_VolcanicRed_Coarse_01_CH", "T_South_VolcanicRed_Coarse_02_CH"]),
        ("VolcanicRed_Fine", ["T_South_VolcanicRed_Fine_02_CH"]),
        ("Dirt_Gravel", ["T_South_Base_Rock_Gravel_01_CH", "T_South_Base_Ground_Gravel_01_CH"]),
        ("Sulfur", ["T_South_Sulfur_Ground_Dirt_01_C"]),
        ("Dunes", ["T_South_Base_Sand_Dunes_04_CH"]),
        ("Forest_Needle", ["T_South_Forest_GroundSoil_01_CH"]),
        ("Forest_Bark", ["T_South_Forest_GroundSoil_01_CH"]),
        ("Forest_Rocks", ["T_South_Forest_PineRocks_01_CH"]),
        ("South_Coarse", ["T_South_Base_Ground_Gravel_01_CH"]),
        ("South_Dirt", ["T_South_Base_Ground_Dirt_02_CH"]),
        ("South_Fine", ["T_South_Base_Ground_Dirt_01_CH"]),
        ("North", ["T_North_Base_Dirt_01_CR"]),
    ];

    readonly Dictionary<string, string?> paths = new(StringComparer.OrdinalIgnoreCase);

    /// Saves the texture of a layer and returns its name. Null for holes and for grass layers without an entry above,
    /// which the renderer tints.
    public string? Save(string layer, TextureFolder folder)
    {
        if (layer.Contains("Visibility")) return null;
        foreach (var name in Candidates(layer))
        {
            if (PathOf(name) is not { } path) continue;
            var texture = provider.LoadPackage(path).GetExports().OfType<UTexture2D>().First();
            _ = folder.Save(texture, 1024, 85, WithoutAlpha) ?? throw new Exception($"{name} cannot be decoded");
            return name;
        }
        return null;
    }

    static IEnumerable<string> Candidates(string layer) =>
        Known.Where(k => layer.Contains(k.Layer, StringComparison.OrdinalIgnoreCase))
            .Where(k => !layer.Contains("Grass") || k.Layer.Contains("Grass"))
            .SelectMany(k => k.Textures);

    string? PathOf(string name)
    {
        if (paths.TryGetValue(name, out var path)) return path;
        path = provider.Files.Keys.FirstOrDefault(k => k.EndsWith($"/{name}.uasset", StringComparison.OrdinalIgnoreCase));
        return paths[name] = path;
    }

    /// _CH and _CR textures keep height or roughness in alpha: dropped, so the renderer reads a plain colour.
    static SKBitmap WithoutAlpha(SKBitmap source)
    {
        var opaque = new SKBitmap(source.Width, source.Height, SKColorType.Rgba8888, SKAlphaType.Opaque);
        using (var canvas = new SKCanvas(opaque))
        {
            canvas.Clear(SKColors.Black);
            canvas.DrawBitmap(source, 0, 0, new SKPaint { BlendMode = SKBlendMode.Src });
        }
        Pixels.MapAlpha(opaque, _ => 255);
        return opaque;
    }
}
