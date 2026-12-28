using System.Text.RegularExpressions;
using CUE4Parse.UE4.Assets.Exports.Material;
using CUE4Parse.UE4.Assets.Exports.Texture;

/// The base colour texture of a material. Nothing marks it in the data, so it is picked by name.
static class BaseColor
{
    static readonly string[] CommonNames =
        ["BaseColor", "Base Color", "Color Base", "Diffuse", "Albedo", "Color", "BC", "Layer01_Color"];

    // Embark naming: "CR" = colour + roughness; the base material before overlay, wear and breakup layers
    static readonly Regex BaseCr = new(
        @"^(1\.\s*Material CR|0\.\s*CS|Base_Material_CR|CR|CR Texture|Material CR)$", RegexOptions.IgnoreCase);
    static readonly Regex AnyCr = new(@"(^|[\s_.])CR(\s*Texture)?$", RegexOptions.IgnoreCase);
    static readonly Regex UpperLayer = new(@"Overlay|Wear|Breakup|Decal|Detail", RegexOptions.IgnoreCase);

    /// Parameter names that stand for the base colour, the surest first.
    static readonly Func<string, bool>[] Choices =
    [
        name => CommonNames.Contains(name, StringComparer.OrdinalIgnoreCase),
        BaseCr.IsMatch,
        name => AnyCr.IsMatch(name) && !UpperLayer.IsMatch(name),
        name => Has(name, "BaseColor") || Has(name, "Diffuse") || Has(name, "Atlas"),
        name => name is "Color Top" or "CR_1",  // debris piles, paving
    ];

    static bool Has(string name, string part) => name.Contains(part, StringComparison.OrdinalIgnoreCase);

    public static UTexture2D? Find(UMaterialInterface material)
    {
        foreach (var link in MaterialChain.Of(material))
        {
            var texture = link switch
            {
                UMaterialInstanceConstant instance => FromParameters(instance),
                UMaterial root => FromReferences(root),
                _ => null,
            };
            if (texture != null) return texture as UTexture2D;
        }
        return null;
    }

    static UTexture? FromParameters(UMaterialInstanceConstant instance)
    {
        foreach (var fits in Choices)
        {
            var parameter = instance.TextureParameterValues.FirstOrDefault(p => fits(p.ParameterInfo.Name.Text));
            if (parameter != null) return MaterialChain.TryLoad<UTexture>(parameter.ParameterValue);
        }
        return null;
    }

    // materials that take noise, gradient or atlas textures, which are no base colour
    static readonly Regex NotSimple = new(
        @"Decal|Mural|Glass|Glow|Light|Emissive|Water|FX|Fresnel|SDF|Sticker|Ocean|Cobweb|Blinds|Win_|^M_Cables_01$",
        RegexOptions.IgnoreCase);

    // masks, normals and noise, never a colour
    static readonly Regex NotColor = new(
        @"_(N|NOH|NOM|NR|NXX|NAO|NAOH|M|MASK|H|HX|AO|ORM|E|EM|Noise|X|XXT|NRH|NX|NN|NCA|NXA)(_|$)"
        + @"|^Default|Noise|BlendFunc|Gradient|Lightbulb|ColoVar|Color_Var|Leaks",
        RegexOptions.IgnoreCase);
    static readonly Regex ColorSuffix = new(@"_(CR|C|CS|CA|CH|BC|D|Diffuse|BaseColor)$", RegexOptions.IgnoreCase);

    /// No colour parameter anywhere: the base material samples its texture directly (M_Road_Dirt_02_B:
    /// T_Road_Dirt_02_B_CR). Only for simple opaque materials with exactly one texture named like a colour.
    static UTexture? FromReferences(UMaterial root)
    {
        if (root.ReferencedTextures is not { Count: > 0 } references || NotSimple.IsMatch(root.Name)) return null;
        var colors = references.Where(r => r != null && !r.IsNull && ColorSuffix.IsMatch(r.Name) && !NotColor.IsMatch(r.Name))
            .DistinctBy(r => r.Name).ToList();
        return colors.Count == 1 ? MaterialChain.TryLoad<UTexture>(colors[0]) : null;
    }
}
