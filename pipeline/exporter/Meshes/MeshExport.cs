// meshes: static and skeletal meshes for the 3D renders.
// Per mesh: <outDir>/m/<hash>.bin  = see Geometry.Save
//           <outDir>/m/<hash>.json = {path, bounds: {min,max}, sections: [{first,count,mat}], materials: [texture|null], …}
//           <outDir>/t/<name>.webp = the textures: base colour ≤ 512 px, normal, lidar
using System.Text.RegularExpressions;
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Material;
using CUE4Parse.UE4.Assets.Exports.Texture;
using CUE4Parse_Conversion.Dto;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

sealed class MeshExport(IFileProvider provider, string outDir)
{
    const int LargeSize = 2048;  // seen from far away over a large area: backdrops, the lidar colour map

    readonly TextureFolder textures = new(provider, outDir);

    public static void Run(IFileProvider provider, string listFile, string outDir)
    {
        Directory.CreateDirectory(Path.Combine(outDir, "m"));
        var export = new MeshExport(provider, outDir);
        int saved = 0, cached = 0, failed = 0;
        foreach (var path in GameFiles.ReadList(listFile))
        {
            var file = Path.Combine(outDir, "m", AssetPath.Hash(path));
            if (export.IsDone(file + ".json"))
            {
                cached++;
                continue;
            }
            try
            {
                export.Export(path, file);
                saved++;
            }
            catch (Exception e)
            {
                failed++;
                Console.Error.WriteLine($"{path}: {e.Message}");
                File.WriteAllText(file + ".json", JsonConvert.SerializeObject(new { path, error = e.Message }));
            }
        }
        Console.Error.WriteLine($"meshes: {saved} exported, {cached} cached, {failed} failed");
    }

    /// Exported again: failed ones, files from before the lidar maps, and those that name a texture the game has twice.
    bool IsDone(string file)
    {
        if (!File.Exists(file)) return false;
        var mesh = JObject.Parse(File.ReadAllText(file));
        if (mesh["lidar"] is null) return false;
        var names = new[] { "materials", "normals", "lidar" }.SelectMany(key => mesh[key]!.Values<string?>());
        return !names.Any(name => name != null && textures.IsAmbiguous(name));
    }

    /// The textures of one section, by name.
    record Look(string? Color, string? Normal, string? Lidar, string? Material, string? Miss);

    void Export(string path, string file)
    {
        var mesh = MeshSource.Load(provider, path);
        Geometry.Save(file + ".bin", mesh.Vertices, mesh.Indices);
        var looks = mesh.Sections.Select(s => ReadLook(path, mesh.Material(s))).ToList();
        File.WriteAllText(file + ".json", JsonConvert.SerializeObject(new
        {
            path,
            bounds = Geometry.Bounds(mesh.Bounds),
            sections = mesh.Sections.Select((s, i) => new { first = s.FirstIndex, count = s.NumFaces * 3, mat = i }),
            materials = looks.Select(l => l.Color),
            normals = looks.Select(l => l.Normal),
            lidar = looks.Select(l => l.Lidar),
            matNames = looks.Select(l => l.Material),
            misses = looks.Where(l => l.Miss != null).Select(l => l.Miss),
        }));
    }

    Look ReadLook(string path, UMaterialInterface? material)
    {
        var color = SaveColor(material) ?? SaveBackdropColor(path);
        if (material is null) return new Look(color, null, null, null, color is null ? "(none)" : null);
        var normal = MaterialTextures.Normal(material);
        var lidar = MaterialTextures.Named(material, "Mesh Lidar Color");
        return new Look(
            color,
            normal is null ? null : textures.SaveNormal(normal),
            lidar is null ? null : textures.Save(lidar, LargeSize, 88),
            MaterialChain.RootName(material),
            color is null ? $"{material.Name}: {MaterialChain.ParameterNames(material)}" : null);
    }

    string? SaveColor(UMaterialInterface? material)
    {
        var texture = material is null ? null : BaseColor.Find(material);
        return texture is null ? null : textures.SaveBaseColor(texture);
    }

    /// Backdrop meshes: the texture may be the parent material's own; its name follows the mesh's
    /// (SM_TBG_BackdropMesh_01_A → *_BackdropMesh_01_A_C*).
    string? SaveBackdropColor(string path)
    {
        if (!path.Contains("/Backdrop/")) return null;
        var folder = path[1..path.LastIndexOf('/')].Replace("Game/", "PioneerGame/Content/");
        var name = Regex.Escape("_" + AssetPath.Name(path).Split('_', 3)[^1]);
        var wanted = new Regex(name + @"_C[A-Z]?\.uasset$", RegexOptions.IgnoreCase);
        var file = provider.Files.Keys.FirstOrDefault(
            k => k.StartsWith(folder, StringComparison.OrdinalIgnoreCase) && wanted.IsMatch(k));
        if (file is null) return null;
        var texture = provider.LoadPackage(file).GetExports().OfType<UTexture2D>().First();
        return textures.SaveBaseColor(texture, LargeSize);
    }
}
