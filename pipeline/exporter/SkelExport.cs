// skel <pliki> <outDir>: geometria modeli ze szkieletem (USkeletalMesh), bez materiałów i tekstur.
//   <outDir>/<nazwa>.json  {path, bones:[{name,parent}], lods:[liczba trójkątów], lod, verts, sections:[{first,faces,mat}]}
//   <outDir>/<nazwa>.bin   f32 pos[3] na wierzchołek (cm, osie UE), potem u16 kość o największej wadze, potem u32 indeksy
// LOD: najdokładniejszy, który ma najwyżej SKEL_TRIS trójkątów (domyślnie 23000); gdy żaden, to najmniejszy.
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.SkeletalMesh;
using CUE4Parse_Conversion.Meshes;
using CUE4Parse_Conversion.Dto;
using CUE4Parse_Conversion.Options;
using Newtonsoft.Json;

static class SkelExport
{
    public static void Run(IFileProvider provider, IEnumerable<string> paths, string outDir)
    {
        provider.ReadScriptData = true;
        Directory.CreateDirectory(outDir);
        var max = int.Parse(Environment.GetEnvironmentVariable("SKEL_TRIS") ?? "23000");
        foreach (var k in paths.Where(p => p.EndsWith(".uasset")))
        {
            var name = Path.GetFileNameWithoutExtension(k);
            var mesh = provider.LoadPackage(k).GetExports().OfType<USkeletalMesh>().FirstOrDefault();
            if (mesh == null) { Console.Error.WriteLine($"{name}: no skeletal mesh"); continue; }
            if (!mesh.TryConvert(out SkeletalMeshDto dto, EMeshQuality.All) || dto.LODs.Count == 0) { Console.Error.WriteLine($"{name}: no LODs"); continue; }
            var tris = dto.LODs.Select(l => l.Indices.Length / 3).ToList();
            var pick = tris.FindIndex(t => t <= max);
            if (pick < 0) pick = tris.IndexOf(tris.Min());
            var lod = dto.LODs[pick];
            using (var bw = new BinaryWriter(File.Create(Path.Combine(outDir, name + ".bin"))))
            {
                foreach (var v in lod.Vertices) { bw.Write((float)v.Position.X); bw.Write((float)v.Position.Y); bw.Write((float)v.Position.Z); }
                foreach (var v in lod.Vertices) bw.Write((ushort)(v.Influences.Length == 0 ? 0 : v.Influences.MaxBy(i => i.Weight).Bone));
                foreach (var i in lod.Indices) bw.Write(i);
            }
            File.WriteAllText(Path.Combine(outDir, name + ".json"), JsonConvert.SerializeObject(new
            {
                path = k,
                bones = dto.Bones.Select(b => new { name = b.Name, parent = b.ParentIndex }),
                lods = tris,
                lod = pick,
                verts = lod.Vertices.Length,
                sections = lod.Sections.Select(s => new { first = s.FirstIndex, faces = s.NumFaces, mat = s.MaterialIndex < dto.Materials.Length ? dto.Materials[s.MaterialIndex].SlotName : "" }),
            }));
            Console.Error.WriteLine($"{name}: LODs {string.Join("/", tris)} → LOD{pick}, {lod.Vertices.Length} verts, {dto.Bones.Length} bones");
        }
    }
}
