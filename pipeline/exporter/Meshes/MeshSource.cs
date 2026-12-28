using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Material;
using CUE4Parse.UE4.Assets.Exports.StaticMesh;
using CUE4Parse_Conversion.Dto;
using CUE4Parse_Conversion.Meshes;
using CUE4Parse_Conversion.Options;

/// A static mesh by its path in the game.
static class MeshSource
{
    public static StaticMeshDto Load(IFileProvider provider, string path)
    {
        var mesh = provider.LoadPackageObject<UStaticMesh>(AssetPath.Object(path));
        if (!mesh.TryConvert(out StaticMeshDto converted, EMeshQuality.Highest) || converted.LODs.Count == 0)
            throw new Exception("no LOD");
        return converted;
    }

    /// The material of a section, or null when there is none or it cannot be read.
    public static UMaterialInterface? Material(StaticMeshDto mesh, MeshSectionDto section)
    {
        var index = section.MaterialIndex;
        if (index < 0 || index >= mesh.Materials.Length) return null;
        return MaterialChain.TryLoad<UMaterialInterface>(mesh.Materials[index].Material);
    }
}
