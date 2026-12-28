// skel <pliki> <outDir>: geometria modeli ze szkieletem (USkeletalMesh), bez materiałów i tekstur.
//   <outDir>/<nazwa>.json  {path, bones:[{name,parent}], lods:[liczba trójkątów], lod, verts, sections:[{first,faces,mat}]}
//   <outDir>/<nazwa>.bin   f32 pos[3] na wierzchołek (cm, osie UE), potem u16 kość o największej wadze, potem u32 indeksy
// LOD: najdokładniejszy, który ma najwyżej SKEL_TRIS trójkątów (domyślnie 23000); gdy żaden, to najmniejszy.
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.SkeletalMesh;
using CUE4Parse_Conversion.Dto;
using CUE4Parse_Conversion.Meshes;
using CUE4Parse_Conversion.Options;
using Newtonsoft.Json;

static class SkelExport
{
    static readonly int MaxTriangles = int.Parse(Environment.GetEnvironmentVariable("SKEL_TRIS") ?? "23000");

    public static void Run(IFileProvider provider, IEnumerable<string> paths, string outDir)
    {
        provider.ReadScriptData = true;
        Directory.CreateDirectory(outDir);
        foreach (var path in paths.Where(p => p.EndsWith(".uasset")))
        {
            var name = Path.GetFileNameWithoutExtension(path);
            var mesh = provider.LoadPackage(path).GetExports().OfType<USkeletalMesh>().FirstOrDefault();
            if (mesh == null)
            {
                Console.Error.WriteLine($"{name}: no skeletal mesh");
                continue;
            }
            if (!mesh.TryConvert(out SkeletalMeshDto model, EMeshQuality.All) || model.LODs.Count == 0)
            {
                Console.Error.WriteLine($"{name}: no LODs");
                continue;
            }
            Save(path, model, Path.Combine(outDir, name));
        }
    }

    static void Save(string path, SkeletalMeshDto model, string file)
    {
        var triangles = model.LODs.Select(l => l.Indices.Length / 3).ToList();
        var pick = PickLod(triangles);
        var lod = model.LODs[pick];
        SaveGeometry(lod, file + ".bin");
        File.WriteAllText(file + ".json", JsonConvert.SerializeObject(new
        {
            path,
            bones = model.Bones.Select(b => new { name = b.Name, parent = b.ParentIndex }),
            lods = triangles,
            lod = pick,
            verts = lod.Vertices.Length,
            sections = Geometry.Sections(lod.Sections, model.Materials),
        }));
        var counts = string.Join("/", triangles);
        Console.Error.WriteLine(
            $"{Path.GetFileName(file)}: LODs {counts} → LOD{pick}, {lod.Vertices.Length} verts, {model.Bones.Length} bones");
    }

    static int PickLod(List<int> triangles)
    {
        var pick = triangles.FindIndex(t => t <= MaxTriangles);
        return pick >= 0 ? pick : triangles.IndexOf(triangles.Min());
    }

    static void SaveGeometry(MeshLodDto<SkinnedMeshVertex> lod, string path)
    {
        using var file = new BinaryWriter(File.Create(path));
        Geometry.WritePositions(file, lod.Vertices);
        foreach (var vertex in lod.Vertices) file.Write(MainBone(vertex));
        Geometry.WriteIndices(file, lod.Indices);
    }

    /// Kość o największej wadze.
    static ushort MainBone(SkinnedMeshVertex vertex)
    {
        var bones = vertex.Influences;
        return bones.Length == 0 ? (ushort)0 : bones.MaxBy(i => i.Weight).Bone;
    }
}
