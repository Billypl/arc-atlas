// scene <pliki> <outDir>: bryły statyczne całego poziomu (.umap) albo blueprintu (.uasset), złożone tak jak w grze.
//   <outDir>/<nazwa>.json    {path, parts:[{mesh, cls, name, m:[16]}]}   m: macierz UE (wiersze, wektor wierszowy, cm)
//   <outDir>/mesh/<bryła>.json {path, lods:[{tris, at, verts, sections:[{first,faces,mat}]}]}
//   <outDir>/mesh/<bryła>.bin  LOD-y po kolei: od bajtu `at` f32 pos[3] na wierzchołek, potem u32 indeksy
// cls to klasa aktora (blueprint), więc po niej widać, co jest rdzeniem, a co kadłubem. Zagnieżdżone poziomy
// (LevelInstance) i aktorzy-dzieci (ChildActorComponent) są rozwijane. LOD-y powyżej SCENE_TRIS
// (domyślnie 25000) są pomijane; który trafi do modelu, decyduje place3d.
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports;
using CUE4Parse.UE4.Assets.Exports.Actor;
using CUE4Parse.UE4.Assets.Exports.Component;
using CUE4Parse.UE4.Assets.Exports.Component.StaticMesh;
using CUE4Parse.UE4.Assets.Exports.Engine;
using CUE4Parse.UE4.Assets.Exports.StaticMesh;
using CUE4Parse.UE4.Objects.Core.Math;
using CUE4Parse.UE4.Objects.Engine;
using CUE4Parse.UE4.Objects.UObject;
using CUE4Parse_Conversion.Dto;
using CUE4Parse_Conversion.Meshes;
using CUE4Parse_Conversion.Options;
using Newtonsoft.Json;

sealed class SceneExport(IFileProvider provider, string outDir)
{
    record Part(string mesh, string cls, string name, float[] m);
    readonly List<Part> parts = [];
    readonly Dictionary<string, UStaticMesh> meshes = [];

    public static void Run(IFileProvider provider, IEnumerable<string> paths, string outDir)
    {
        provider.ReadScriptData = true;
        PropertyUtil.SearchPropertyInTemplate = true; // komponent w poziomie zapisuje tylko to, co różni go od blueprintu
        Directory.CreateDirectory(Path.Combine(outDir, "mesh"));
        foreach (var k in paths.Distinct())
        {
            var s = new SceneExport(provider, outDir);
            if (k.EndsWith(".umap")) s.Level(k, FTransform.Identity, 0);
            else s.Blueprint(provider.LoadPackage(k).GetExports().OfType<UBlueprintGeneratedClass>().First(), FTransform.Identity, 0);
            s.Save(k);
        }
    }

    void Level(string path, FTransform at, int depth)
    {
        foreach (var o in provider.LoadPackage(path).GetExports())
        {
            if (o is UStaticMeshComponent c) Add(c, World(c) * at, o.Outer?.Load() as UObject);
            else if (o is UObject a && depth < 6 && a.TryGetValue(out FSoftObjectPath w, "WorldAsset") && !w.AssetPathName.IsNone)
            {
                var root = a.GetOrDefault<FPackageIndex>("RootComponent")?.Load<USceneComponent>();
                var sub = provider.Files.Keys.FirstOrDefault(f => f.EndsWith(".umap") && f.EndsWith(w.AssetPathName.Text.Split('.')[0].Replace("/Game/", "/Content/") + ".umap", StringComparison.OrdinalIgnoreCase));
                if (sub != null) Level(sub, (root == null ? FTransform.Identity : World(root)) * at, depth + 1);
                else Console.Error.WriteLine($"  no level {w.AssetPathName}");
            }
        }
    }

    /// Położenie komponentu w poziomie. Biblioteka pomija gniazda (AttachSocketName), a wisi na nich np. 12 celów kombajnu.
    static FTransform World(USceneComponent c)
    {
        var at = c.GetRelativeTransform();
        if (c.GetOrDefault<FPackageIndex>("AttachParent")?.Load() is not USceneComponent p) return at;
        return at * Socket(p, c.GetOrDefault<FName>("AttachSocketName").Text) * World(p);
    }

    static FTransform Socket(USceneComponent on, string name)
    {
        if (name is "None" or "" || on is not UStaticMeshComponent m || m.GetLoadedStaticMesh() is not { } mesh) return FTransform.Identity;
        foreach (var i in mesh.GetOrDefault<FPackageIndex[]>("Sockets") ?? [])
            if (i.Load() is { } s && s.GetOrDefault<FName>("SocketName").Text == name)
                return new FTransform(s.GetOrDefault("RelativeRotation", new FRotator()), s.GetOrDefault("RelativeLocation", FVector.ZeroVector), s.GetOrDefault("RelativeScale", FVector.OneVector));
        Console.Error.WriteLine($"  {mesh.Name}: no socket {name}");
        return FTransform.Identity;
    }

    void Blueprint(UStruct cls, FTransform at, int depth)
    {
        // komponenty dodane w blueprincie: drzewo węzłów SCS, od klasy bazowej w dół
        var chain = new List<UBlueprintGeneratedClass>();
        for (UStruct? s = cls; s is UBlueprintGeneratedClass b; s = b.SuperStruct?.Load<UStruct>()) chain.Insert(0, b);
        var world = new Dictionary<string, FTransform>();
        foreach (var b in chain)
        {
            var scs = b.GetOrDefault<FPackageIndex>("SimpleConstructionScript")?.Load<USimpleConstructionScript>();
            if (scs == null) continue;
            foreach (var n in scs.GetRootNodes())
            {
                var parent = n.GetOrDefault<FName>("ParentComponentOrVariableName").Text;
                Node(n, null, world.TryGetValue(parent, out var p) ? p : at, cls, world, depth);
            }
        }
        // komponenty z klasy natywnej (np. StaticMeshComponent aktora) siedzą w obiekcie domyślnym
        foreach (var o in cls.Owner!.GetExports())
            if (o is UStaticMeshComponent c && o.Outer?.Name.Text.StartsWith("Default__") == true) Add(c, World(c) * at, null, cls.Name);
    }

    void Node(USCS_Node n, USceneComponent? on, FTransform parent, UStruct cls, Dictionary<string, FTransform> world, int depth)
    {
        var tpl = n.GetComponentTemplateAsIndex().Load();
        var at = parent;
        if (tpl is USceneComponent s)
        {
            at = s.GetRelativeTransform() * (on == null ? parent : Socket(on, n.GetOrDefault<FName>("AttachToName").Text) * parent);
            world[n.InternalVariableName.Text] = at;
            if (s is UStaticMeshComponent c) Add(c, at, null, cls.Name);
            else if (depth < 6 && s.TryGetValue(out FPackageIndex child, "ChildActorClass") && child.Load() is UBlueprintGeneratedClass b) Blueprint(b, at, depth + 1);
        }
        foreach (var k in n.GetChildNodes()) Node(k, tpl as USceneComponent, at, cls, world, depth);
    }

    void Add(UStaticMeshComponent c, FTransform at, UObject? actor, string? cls = null)
    {
        if (!c.GetOrDefault("bVisible", true) || c.GetOrDefault("bHiddenInGame", false) || actor?.GetOrDefault("bHidden", false) == true) return;
        UStaticMesh? mesh;
        try { mesh = c.GetLoadedStaticMesh(); } catch { return; }
        if (mesh == null) return;
        meshes.TryAdd(mesh.Name, mesh);
        var all = c is UInstancedStaticMeshComponent i && i.GetInstances() is { Length: > 0 } list ? list.Select(x => x.TransformData * at) : [at];
        foreach (var t in all)
        {
            var m = t.ToMatrixWithScale();
            parts.Add(new Part(mesh.Name, cls ?? actor?.ExportType ?? "", c.Name,
                [m.M00, m.M01, m.M02, m.M03, m.M10, m.M11, m.M12, m.M13, m.M20, m.M21, m.M22, m.M23, m.M30, m.M31, m.M32, m.M33]));
        }
    }

    void Save(string path)
    {
        var max = int.Parse(Environment.GetEnvironmentVariable("SCENE_TRIS") ?? "25000");
        foreach (var (name, mesh) in meshes)
        {
            var file = Path.Combine(outDir, "mesh", name);
            if (File.Exists(file + ".json")) continue;
            if (!mesh.TryConvert(out StaticMeshDto dto, EMeshQuality.All) || dto.LODs.Count == 0) { Console.Error.WriteLine($"  {name}: no LODs"); continue; }
            var keep = dto.LODs.Where(l => l.Indices.Length / 3 <= max).ToList();
            if (keep.Count == 0) keep = [dto.LODs.MinBy(l => l.Indices.Length)!];
            var lods = new List<object>();
            using (var bw = new BinaryWriter(File.Create(file + ".bin")))
                foreach (var lod in keep)
                {
                    lods.Add(new
                    {
                        tris = lod.Indices.Length / 3, at = bw.BaseStream.Position, verts = lod.Vertices.Length,
                        sections = lod.Sections.Select(s => new { first = s.FirstIndex, faces = s.NumFaces, mat = s.MaterialIndex < dto.Materials.Length ? dto.Materials[s.MaterialIndex].SlotName : "" }).ToList(),
                    });
                    foreach (var v in lod.Vertices) { bw.Write((float)v.Position.X); bw.Write((float)v.Position.Y); bw.Write((float)v.Position.Z); }
                    foreach (var i in lod.Indices) bw.Write(i);
                }
            File.WriteAllText(file + ".json", JsonConvert.SerializeObject(new { path = mesh.GetPathName(), lods }));
        }
        File.WriteAllText(Path.Combine(outDir, Path.GetFileNameWithoutExtension(path) + ".json"), JsonConvert.SerializeObject(new { path, parts }));
        Console.Error.WriteLine($"{Path.GetFileNameWithoutExtension(path)}: {parts.Count} parts, {meshes.Count} meshes");
    }
}
