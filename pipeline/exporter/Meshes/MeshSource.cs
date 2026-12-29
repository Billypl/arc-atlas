using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports;
using CUE4Parse.UE4.Assets.Exports.Material;
using CUE4Parse.UE4.Assets.Exports.SkeletalMesh;
using CUE4Parse.UE4.Assets.Exports.StaticMesh;
using CUE4Parse.UE4.Objects.Core.Math;
using CUE4Parse_Conversion.Dto;
using CUE4Parse_Conversion.Meshes;
using CUE4Parse_Conversion.Options;

/// The most detailed version of a mesh, whichever kind it is in the game.
record GameMesh(FBox Bounds, IMeshVertex[] Vertices, uint[] Indices, MeshSectionDto[] Sections, UMaterialInterface?[] Materials)
{
    /// The material of a section, or null when there is none or it cannot be read.
    public UMaterialInterface? Material(MeshSectionDto section) => Materials.ElementAtOrDefault(section.MaterialIndex);
}

/// A static or skeletal mesh by its path in the game. Materials that a blueprint puts on it follow the path:
/// /Game/A/SM_B#1=/Game/A/MI_Red (slot 1; more of them with more #).
static class MeshSource
{
    public static GameMesh Load(IFileProvider provider, string path)
    {
        var parts = path.Split('#');
        var mesh = Convert(provider.LoadPackageObject<UObject>(AssetPath.Object(parts[0])));
        foreach (var change in parts.Skip(1)) Repaint(provider, mesh, change);
        return mesh;
    }

    static GameMesh Convert(UObject mesh)
    {
        if (mesh is UStaticMesh solid && solid.TryConvert(out StaticMeshDto model, EMeshQuality.Highest) && model.LODs.Count > 0)
            return Read(model.Bounds, model.LODs[0], model.Materials);
        if (mesh is USkeletalMesh jointed && jointed.TryConvert(out SkeletalMeshDto body, EMeshQuality.Highest) && body.LODs.Count > 0)
            return Read(body.Bounds, body.LODs[0], body.Materials);
        throw new Exception("no LOD");
    }

    static GameMesh Read<T>(FBox bounds, MeshLodDto<T> lod, MeshMaterialDto[] materials) where T : struct, IMeshVertex =>
        new(bounds, lod.Vertices.Cast<IMeshVertex>().ToArray(), lod.Indices, lod.Sections,
            materials.Select(m => MaterialChain.TryLoad<UMaterialInterface>(m.Material)).ToArray());

    static void Repaint(IFileProvider provider, GameMesh mesh, string change)
    {
        var (slot, material) = (int.Parse(change.Split('=')[0]), change.Split('=')[1]);
        mesh.Materials[slot] = provider.LoadPackageObject<UMaterialInterface>(AssetPath.Object(material));
    }
}
