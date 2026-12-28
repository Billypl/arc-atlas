using System.Text.RegularExpressions;
using CUE4Parse.UE4.Assets.Exports.Material;
using CUE4Parse.UE4.Assets.Exports.Texture;

/// Textures found by the name of a material parameter, the nearest instance first.
static class MaterialTextures
{
    static readonly Regex NormalParameter = new(
        @"^(0\.\s*NOH|Normal|NormalMap|Normal Map|NOH|NR|Normal Base|NXX/NMX Texture|1\.\s*Material NOH|Base_Material_NOH|Layer01_Normal)$",
        RegexOptions.IgnoreCase);

    /// Embark packs normals as XY in RG (NOH = normal+occlusion+height, NR = +roughness, NXX/NMX), with DirectX green.
    public static UTexture2D? Normal(UMaterialInterface material)
    {
        foreach (var instance in MaterialChain.Of(material).OfType<UMaterialInstanceConstant>())
        {
            var parameter = instance.TextureParameterValues.FirstOrDefault(p => NormalParameter.IsMatch(p.ParameterInfo.Name.Text));
            if (MaterialChain.TryLoad<UTexture>(parameter?.ParameterValue) is { } texture) return texture as UTexture2D;
        }
        return null;
    }

    /// By the exact name, e.g. "Mesh Lidar Color": the world colour map that nature materials project from above.
    public static UTexture2D? Named(UMaterialInterface material, string name)
    {
        var parameter = MaterialChain.Of(material).OfType<UMaterialInstanceConstant>()
            .SelectMany(instance => instance.TextureParameterValues)
            .FirstOrDefault(p => p.ParameterInfo.Name.Text == name);
        return MaterialChain.TryLoad<UTexture2D>(parameter?.ParameterValue);
    }
}
