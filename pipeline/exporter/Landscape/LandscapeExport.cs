// landscape: terrain, one mesh per streaming proxy, with CUE4Parse's landscape converter.
// Per line <package>|<proxy> of the list:
//   <outDir>/l/<hash>.bin   = see Geometry.Save; positions in the proxy's own space, bounds in the .json
//   <outDir>/l/<hash>.w.bin = weights of the paint layers, see LayerWeights.Save
//   <outDir>/l/<hash>.json  = {pkg, name, bounds, sectionBase, color, layers: [{name, texture}]}
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Actor;
using CUE4Parse.UE4.Assets.Exports.Component.Landscape;
using CUE4Parse.UE4.Assets.Exports.Material;
using CUE4Parse.UE4.Objects.Core.Math;
using CUE4Parse.UE4.Objects.UObject;
using CUE4Parse_Conversion.Meshes;
using CUE4Parse_Conversion.Options;
using Newtonsoft.Json;

sealed class LandscapeExport(IFileProvider provider, string outDir)
{
    readonly TextureFolder textures = new(provider, outDir);
    readonly LayerTextures layerTextures = new(provider);

    public static void Run(IFileProvider provider, string listFile, string outDir)
    {
        Directory.CreateDirectory(Path.Combine(outDir, "l"));
        var export = new LandscapeExport(provider, outDir);
        int saved = 0, failed = 0;
        foreach (var line in GameFiles.ReadList(listFile).Where(l => l.Contains('|')).Distinct())
        {
            var (package, name) = (line.Split('|')[0], line.Split('|')[1]);
            var file = Path.Combine(outDir, "l", AssetPath.Hash($"{package}|{name}"));
            if (IsDone(file)) continue;
            try
            {
                export.Export(package, name, file);
                saved++;
            }
            catch (Exception e)
            {
                failed++;
                Console.Error.WriteLine($"{package}|{name}: {e.Message}");
            }
        }
        Console.Error.WriteLine($"landscape: {saved} exported, {failed} failed");
    }

    /// Files from before the layer weights are exported again.
    static bool IsDone(string file) =>
        File.Exists(file + ".bin") && File.ReadAllText(file + ".json").Contains("\"layers\"");

    void Export(string package, string name, string file)
    {
        var proxy = provider.LoadPackage(package + ".umap").GetExports().OfType<ALandscapeProxy>().First(e => e.Name == name);
        var components = proxy.LandscapeComponents.Select(c => c.Load<ULandscapeComponent>()).OfType<ULandscapeComponent>().ToArray();
        const ELandscapeFlags parts = ELandscapeFlags.Mesh | ELandscapeFlags.Weightmap;
        if (!MeshConverter.TryConvert(proxy, components, parts, out var mesh, out _, out var images) || mesh.LODs.Count == 0)
            throw new Exception("convert failed");

        var weights = new LayerWeights(images, components);
        foreach (var component in components) weights.AddFromMaterial(component);
        weights.Save(file + ".w.bin");
        Geometry.Save(file + ".bin", mesh.LODs[0].Vertices, mesh.LODs[0].Indices);
        var corner = proxy.GetOrDefault<FIntPoint>("SectionBase");
        File.WriteAllText(file + ".json", JsonConvert.SerializeObject(new
        {
            pkg = package,
            name,
            bounds = Geometry.Bounds(mesh.Bounds),
            sectionBase = new[] { corner.X, corner.Y },
            color = SaveColorMap(name, components),
            layers = weights.Layers.Select(layer => new { name = layer, texture = layerTextures.Save(layer, textures) }).ToList(),
        }));
    }

    /// The baked colour map of the tile (OverrideMaterial → "Color" texture, e.g. T_TheDam_01_Color_x4_y6).
    string? SaveColorMap(string name, ULandscapeComponent[] components)
    {
        try
        {
            var material = components.Select(c => c.GetOrDefault<FPackageIndex>("OverrideMaterial"))
                .FirstOrDefault(i => i is { IsNull: false })?.Load<UMaterialInterface>();
            var texture = material is null ? null : BaseColor.Find(material);
            return texture is null ? null : textures.SaveBaseColor(texture, 2048);
        }
        catch (Exception e)
        {
            Console.Error.WriteLine($"{name}: colour {e.Message}");
            return null;
        }
    }
}
