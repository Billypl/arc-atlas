// scene <pliki> <outDir>: bryły statyczne całego poziomu (.umap) albo blueprintu (.uasset), złożone tak jak w grze.
//   <outDir>/<nazwa>.json    {path, parts:[{mesh, cls, name, m:[16]}]}   m: macierz UE (wiersze, wektor wierszowy, cm)
//   <outDir>/mesh/<bryła>.*  siatki, patrz SceneMeshes.cs
// cls to klasa aktora (blueprint), więc po niej widać, co jest rdzeniem, a co kadłubem. Zagnieżdżone poziomy
// (LevelInstance) i aktorzy-dzieci (ChildActorComponent) są rozwijane.
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports;
using CUE4Parse.UE4.Assets.Exports.Component;
using CUE4Parse.UE4.Assets.Exports.Component.StaticMesh;
using CUE4Parse.UE4.Assets.Exports.Engine;
using CUE4Parse.UE4.Assets.Exports.StaticMesh;
using CUE4Parse.UE4.Objects.Core.Math;
using CUE4Parse.UE4.Objects.Engine;
using CUE4Parse.UE4.Objects.UObject;
using Newtonsoft.Json;

sealed class SceneExport(IFileProvider provider)
{
    const int MaxDepth = 6;  // tyle poziomów w poziomie albo aktorów w aktorze

    record Part(string mesh, string cls, string name, float[] m);
    readonly List<Part> parts = [];
    readonly Dictionary<string, UStaticMesh> meshes = [];

    public static void Run(IFileProvider provider, IEnumerable<string> paths, string outDir)
    {
        provider.ReadScriptData = true;
        PropertyUtil.SearchPropertyInTemplate = true; // komponent w poziomie zapisuje tylko to, co różni go od blueprintu
        Directory.CreateDirectory(Path.Combine(outDir, "mesh"));
        foreach (var path in paths.Distinct())
        {
            var scene = new SceneExport(provider);
            if (path.EndsWith(".umap"))
                scene.AddLevel(path, FTransform.Identity, 0);
            else
                scene.AddBlueprint(BlueprintIn(provider, path), FTransform.Identity, 0);
            scene.Save(path, outDir);
        }
    }

    static UBlueprintGeneratedClass BlueprintIn(IFileProvider provider, string path) =>
        provider.LoadPackage(path).GetExports().OfType<UBlueprintGeneratedClass>().First();

    void AddLevel(string path, FTransform at, int depth)
    {
        foreach (var item in provider.LoadPackage(path).GetExports())
        {
            if (item is UStaticMeshComponent component)
                Add(component, Placement.InLevel(component) * at, item.Outer?.Load() as UObject);
            else if (item is UObject actor && depth < MaxDepth)
                AddNestedLevel(actor, at, depth);
        }
    }

    void AddNestedLevel(UObject actor, FTransform at, int depth)
    {
        if (!actor.TryGetValue(out FSoftObjectPath world, "WorldAsset") || world.AssetPathName.IsNone) return;
        var end = world.AssetPathName.Text.Split('.')[0].Replace("/Game/", "/Content/") + ".umap";
        var path = provider.Files.Keys.FirstOrDefault(
            f => f.EndsWith(".umap") && f.EndsWith(end, StringComparison.OrdinalIgnoreCase));
        if (path == null)
        {
            Console.Error.WriteLine($"  no level {world.AssetPathName}");
            return;
        }
        var root = actor.GetOrDefault<FPackageIndex>("RootComponent")?.Load<USceneComponent>();
        AddLevel(path, (root == null ? FTransform.Identity : Placement.InLevel(root)) * at, depth + 1);
    }

    void AddBlueprint(UStruct cls, FTransform at, int depth)
    {
        // komponenty dodane w blueprincie: drzewo węzłów SCS, od klasy bazowej w dół
        var chain = new List<UBlueprintGeneratedClass>();
        for (UStruct? s = cls; s is UBlueprintGeneratedClass b; s = b.SuperStruct?.Load<UStruct>()) chain.Insert(0, b);
        var placed = new Dictionary<string, FTransform>();
        foreach (var blueprint in chain)
        {
            var script = blueprint.GetOrDefault<FPackageIndex>("SimpleConstructionScript")?.Load<USimpleConstructionScript>();
            foreach (var node in script?.GetRootNodes() ?? [])
            {
                var parent = node.GetOrDefault<FName>("ParentComponentOrVariableName").Text;
                AddNode(node, null, placed.TryGetValue(parent, out var p) ? p : at, cls, placed, depth);
            }
        }
        // komponenty z klasy natywnej (np. StaticMeshComponent aktora) siedzą w obiekcie domyślnym
        foreach (var component in cls.Owner!.GetExports().OfType<UStaticMeshComponent>())
            if (component.Outer?.Name.Text.StartsWith("Default__") == true)
                Add(component, Placement.InLevel(component) * at, null, cls.Name);
    }

    void AddNode(USCS_Node node, USceneComponent? on, FTransform parent, UStruct cls, Dictionary<string, FTransform> placed, int depth)
    {
        var template = node.GetComponentTemplateAsIndex().Load() as USceneComponent;
        var at = parent;
        if (template != null)
        {
            var under = on == null ? parent : Placement.Socket(on, node.GetOrDefault<FName>("AttachToName").Text) * parent;
            at = template.GetRelativeTransform() * under;
            placed[node.InternalVariableName.Text] = at;
            if (template is UStaticMeshComponent component)
                Add(component, at, null, cls.Name);
            else if (depth < MaxDepth && ChildActor(template) is { } child)
                AddBlueprint(child, at, depth + 1);
        }
        foreach (var next in node.GetChildNodes()) AddNode(next, template, at, cls, placed, depth);
    }

    static UBlueprintGeneratedClass? ChildActor(USceneComponent component) =>
        component.TryGetValue(out FPackageIndex child, "ChildActorClass") ? child.Load() as UBlueprintGeneratedClass : null;

    void Add(UStaticMeshComponent component, FTransform at, UObject? actor, string? cls = null)
    {
        if (IsHidden(component, actor) || MeshOf(component) is not { } mesh) return;
        meshes.TryAdd(mesh.Name, mesh);
        foreach (var transform in Placement.Instances(component, at))
            parts.Add(new Part(mesh.Name, cls ?? actor?.ExportType ?? "", component.Name, Placement.Matrix(transform)));
    }

    static bool IsHidden(UStaticMeshComponent component, UObject? actor) =>
        !component.GetOrDefault("bVisible", true)
        || component.GetOrDefault("bHiddenInGame", false)
        || actor?.GetOrDefault("bHidden", false) == true;

    static UStaticMesh? MeshOf(UStaticMeshComponent component)
    {
        try
        {
            return component.GetLoadedStaticMesh();
        }
        catch
        {
            return null;
        }
    }

    void Save(string path, string outDir)
    {
        foreach (var (name, mesh) in meshes) SceneMeshes.Save(name, mesh, Path.Combine(outDir, "mesh", name));
        var scene = Path.GetFileNameWithoutExtension(path);
        File.WriteAllText(Path.Combine(outDir, scene + ".json"), JsonConvert.SerializeObject(new { path, parts }));
        Console.Error.WriteLine($"{scene}: {parts.Count} parts, {meshes.Count} meshes");
    }
}
