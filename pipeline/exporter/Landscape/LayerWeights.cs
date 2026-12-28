using CUE4Parse.UE4.Assets.Exports.Component.Landscape;
using CUE4Parse.UE4.Assets.Exports.Material;
using CUE4Parse.UE4.Assets.Exports.Texture;
using CUE4Parse.UE4.Assets.Objects;
using CUE4Parse.UE4.Objects.Core.Math;
using CUE4Parse.UE4.Objects.UObject;
using SkiaSharp;

/// How much of each paint layer there is at every vertex of a terrain tile. Most of it comes from the converter.
///
/// Some components are cooked with an empty WeightmapLayerAllocations (the town of 114), and the converter sees no ground
/// there. Their material instance still names the weight textures (Weightmap0..n) and each layer's channel;
/// MobileWeightmapLayerAllocations says which texture. Checked byte for byte against the converter (LAND_MATW=all).
sealed class LayerWeights
{
    static readonly bool FromMaterialEverywhere = Environment.GetEnvironmentVariable("LAND_MATW") == "all";

    readonly Dictionary<string, SKBitmap> maps;
    readonly int size;  // vertices along one side of the tile
    readonly int left;
    readonly int top;

    public LayerWeights(Dictionary<string, SKBitmap> converted, ULandscapeComponent[] components)
    {
        maps = converted.Where(m => m.Value != null && !m.Key.StartsWith("NormalMap")).ToDictionary(m => m.Key, m => m.Value);
        left = components.Min(c => c.SectionBaseX);
        top = components.Min(c => c.SectionBaseY);
        size = maps.Count > 0 ? maps.Values.First().Width : 0;
        if (size == 0) size = components.Max(c => c.SectionBaseX) - left + components[0].ComponentSizeQuads + 1;
    }

    public IEnumerable<string> Layers => maps.Keys;

    /// [u32 size][u32 layers][u8 weight * size * size per layer]
    public void Save(string path)
    {
        using var file = new BinaryWriter(File.Create(path));
        file.Write((uint)size);
        file.Write((uint)maps.Count);
        foreach (var map in maps.Values)
            for (var y = 0; y < size; y++)
                for (var x = 0; x < size; x++)
                    file.Write(map.GetPixel(x, y).Red);
    }

    /// Adds the weights of a component the converter saw nothing in. Skipped when the material has the same texture in two
    /// slots: the cook dropped the ground weights there (components with a visibility allocation only).
    public void AddFromMaterial(ULandscapeComponent component)
    {
        if (!FromMaterialEverywhere && HasGround(component)) return;
        var material = component.GetOrDefault<FPackageIndex[]>("MaterialInstances", [])
            .FirstOrDefault()?.Load<UMaterialInstanceConstant>();
        if (material == null) return;
        var label = $"landscape: {component.Name} ({component.SectionBaseX},{component.SectionBaseY})";
        var textures = ByNumber(material.TextureParameterValues);
        if (textures.Values.DistinctBy(t => t.Name).Count() != textures.Count)
        {
            Console.Error.WriteLine($"{label}: ground weights not in the cook");
            return;
        }
        var images = ReadImages(textures);
        var masks = LayerMasks(material);
        var added = new List<string>();
        foreach (var (layer, texture, mobileChannel) in MobileAllocations(component))
        {
            if (layer.Length == 0 || layer.Contains("Visibility") || !images.TryGetValue(texture, out var image)) continue;
            // the mobile list packs the channels anew (layers without weight are dropped); the material has the real one
            var name = layer.Replace("_LayerInfo", "");
            var channel = masks.TryGetValue(name, out var mask) ? ChannelOf(mask) : mobileChannel;
            added.Add($"{name} {Copy(image, channel, component, MapOf(layer)):0}");
        }
        Console.Error.WriteLine($"{label}: weights from the material: {string.Join(", ", added)}");
    }

    static bool HasGround(ULandscapeComponent component) =>
        component.GetWeightmapLayerAllocations().Any(a => !(a.LayerInfo?.Name ?? "").Contains("Visibility"));

    /// The parameters Weightmap0, Weightmap1 … by their number.
    static Dictionary<int, FPackageIndex> ByNumber(IEnumerable<FTextureParameterValue> parameters) =>
        parameters.Where(p => p.ParameterInfo.Name.Text.StartsWith("Weightmap"))
            .ToDictionary(p => int.Parse(p.ParameterInfo.Name.Text["Weightmap".Length..]), p => p.ParameterValue);

    static Dictionary<int, SKBitmap> ReadImages(Dictionary<int, FPackageIndex> textures)
    {
        var images = new Dictionary<int, SKBitmap>();
        foreach (var (number, reference) in textures)
        {
            var texture = reference.Load<UTexture2D>();
            if (texture is not null && Pixels.ReadRaw(texture) is { } image) images[number] = image;
        }
        return images;
    }

    /// LayerMask_<layer>: the channel of a layer, as a colour with a 1 in it.
    static Dictionary<string, FLinearColor> LayerMasks(UMaterialInstanceConstant material) =>
        material.VectorParameterValues.Where(p => p.ParameterInfo.Name.Text.StartsWith("LayerMask_") && p.ParameterValue != null)
            .ToDictionary(p => p.ParameterInfo.Name.Text["LayerMask_".Length..], p => p.ParameterValue!.Value);

    static int ChannelOf(FLinearColor mask)
    {
        if (mask.R > 0.5f) return 0;
        if (mask.G > 0.5f) return 1;
        return mask.B > 0.5f ? 2 : 3;
    }

    static IEnumerable<(string Layer, int Texture, int Channel)> MobileAllocations(ULandscapeComponent component) =>
        component.GetOrDefault<FStructFallback[]>("MobileWeightmapLayerAllocations", []).Select(a => (
            a.GetOrDefault<FPackageIndex>("LayerInfo")?.Name ?? "",
            (int)a.GetOrDefault<byte>("WeightmapTextureIndex"),
            (int)a.GetOrDefault<byte>("WeightmapTextureChannel")));

    SKBitmap MapOf(string layer)
    {
        if (maps.TryGetValue(layer, out var map)) return map;
        map = new SKBitmap(size, size);
        map.Erase(SKColors.Black);
        return maps[layer] = map;
    }

    /// Copies one channel to the component's place in the tile. Returns the mean weight.
    double Copy(SKBitmap from, int channel, ULandscapeComponent component, SKBitmap to)
    {
        var quads = component.ComponentSizeQuads;
        double sum = 0;
        for (var y = 0; y <= quads; y++)
            for (var x = 0; x <= quads; x++)
            {
                var weight = Channel(from.GetPixel(Texel(x, component), Texel(y, component)), channel);
                sum += weight;
                to.SetPixel(component.SectionBaseX - left + x, component.SectionBaseY - top + y, new SKColor(weight, weight, weight));
            }
        return sum / (quads + 1) / (quads + 1);
    }

    /// Each subsection stores its own border vertex: texel = vertex + number of the subsection.
    static int Texel(int vertex, ULandscapeComponent component)
    {
        var quad = vertex == component.ComponentSizeQuads ? vertex - 1 : vertex;
        return vertex + Math.Min(quad / component.SubsectionSizeQuads, component.NumSubsections - 1);
    }

    static byte Channel(SKColor color, int channel) => channel switch
    {
        0 => color.Red,
        1 => color.Green,
        2 => color.Blue,
        _ => color.Alpha,
    };
}
