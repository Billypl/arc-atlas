// Siatki brył ze scen, każda w kilku dokładnościach (LOD).
//   mesh/<bryła>.json {path, lods:[{tris, at, verts, sections:[{first,faces,mat}]}]}
//   mesh/<bryła>.bin  LOD-y po kolei: od bajtu `at` f32 pos[3] na wierzchołek, potem u32 indeksy
// LOD-y powyżej SCENE_TRIS trójkątów (domyślnie 25000) są pomijane; który trafi do modelu, decyduje place3d.
using CUE4Parse.UE4.Assets.Exports.StaticMesh;
using CUE4Parse_Conversion.Dto;
using CUE4Parse_Conversion.Meshes;
using CUE4Parse_Conversion.Options;
using Newtonsoft.Json;

static class SceneMeshes
{
    static readonly int MaxTriangles = int.Parse(Environment.GetEnvironmentVariable("SCENE_TRIS") ?? "25000");

    /// Bryła zapisana wcześniej zostaje bez zmian.
    public static void Save(string name, UStaticMesh mesh, string file)
    {
        if (File.Exists(file + ".json")) return;
        if (!mesh.TryConvert(out StaticMeshDto model, EMeshQuality.All) || model.LODs.Count == 0)
        {
            Console.Error.WriteLine($"  {name}: no LODs");
            return;
        }
        var lods = SaveGeometry(LodsToKeep(model), model.Materials, file + ".bin");
        File.WriteAllText(file + ".json", JsonConvert.SerializeObject(new { path = mesh.GetPathName(), lods }));
    }

    static List<MeshLodDto<MeshVertex>> LodsToKeep(StaticMeshDto model)
    {
        var small = model.LODs.Where(l => l.Indices.Length / 3 <= MaxTriangles).ToList();
        return small.Count > 0 ? small : [model.LODs.MinBy(l => l.Indices.Length)!];
    }

    static List<object> SaveGeometry(List<MeshLodDto<MeshVertex>> lods, MeshMaterialDto[] materials, string path)
    {
        using var file = new BinaryWriter(File.Create(path));
        var saved = new List<object>();
        foreach (var lod in lods)
        {
            saved.Add(new
            {
                tris = lod.Indices.Length / 3,
                at = file.BaseStream.Position,
                verts = lod.Vertices.Length,
                sections = Geometry.Sections(lod.Sections, materials),
            });
            Geometry.WritePositions(file, lod.Vertices);
            Geometry.WriteIndices(file, lod.Indices);
        }
        return saved;
    }
}
