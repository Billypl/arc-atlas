// items: for "search by item" (issue #12 of the old loot map repo), every DA_Item_* with where it can be placed in socket
// containers, its UI metadata (name key, quality, category tags), and icons of the items that can be placed as small WebPs.
//
// The link item → container is the item's own `StaticLootPlacement[] {SocketTag, ExcludeTags}`: it can appear in a
// socket container whose tag is SocketTag or a child of it, unless an ExcludeTag matches. There are no odds in client
// data: the tables and the LootPlacementHandler that weigh them are cooked out of the client (docs/PIPELINE.md §2b).
using CUE4Parse.FileProvider;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

sealed class ItemsExport(IFileProvider provider, string iconDir)
{
    record Name(string? table, string? key, string? source);
    record Placement(string socket, List<string> exclude);
    record Item(string id, Name? name, int? quality, List<string>? display, List<string>? drop, List<Placement> place, string? icon);

    readonly List<string> packages = provider.Files.Keys.Where(k => k.EndsWith(".uasset")).ToList();

    public static void Run(IFileProvider provider, string? outFile, string? iconDir)
    {
        outFile ??= Path.Combine(Folders.Maps, "cache/items-raw.json");
        iconDir ??= Path.Combine(Folders.Maps, "public/icons");
        Directory.CreateDirectory(Path.GetDirectoryName(outFile)!);
        Directory.CreateDirectory(iconDir);
        var (items, failed) = new ItemsExport(provider, iconDir).ReadAll();
        File.WriteAllText(outFile, JsonConvert.SerializeObject(items));
        var placeable = items.Count(i => i.place.Count > 0);
        var icons = items.Count(i => i.icon != null);
        Console.Error.WriteLine($"items: {items.Count} ({placeable} placeable), {icons} icons, {failed} failed → {outFile}");
    }

    (List<Item> Items, int Failed) ReadAll()
    {
        var metadata = packages.Where(k => Path.GetFileName(k).StartsWith("DA_UIMetaData_"))
            .GroupBy(k => Path.GetDirectoryName(k)!).ToDictionary(g => g.Key, g => g.ToList());
        var items = new List<Item>();
        var failed = 0;
        foreach (var path in packages.Where(k => Path.GetFileName(k).StartsWith("DA_Item_")).OrderBy(k => k))
        {
            try
            {
                var nearby = metadata.GetValueOrDefault(Path.GetDirectoryName(path)!) ?? [];
                if (Read(path, nearby) is { } item) items.Add(item);
            }
            catch (Exception e)
            {
                failed++;
                Console.Error.WriteLine($"{path}: {e.Message}");
            }
        }
        return (items, failed);
    }

    Item? Read(string path, List<string> metadataNearby)
    {
        if (Properties(path, "ItemDataAsset") is not { } item) return null;
        var id = Path.GetFileNameWithoutExtension(path);
        var place = Placements(item);
        var metadataPath = MetadataOf(id, metadataNearby);
        var ui = metadataPath is null ? null : Properties(metadataPath, "UIGameplayItemMetaDataItem");
        var name = ui?["ItemName"];
        return new Item(
            id,
            name is null ? null : new Name(name["TableId"]?.ToString(), name["Key"]?.ToString(), name["SourceString"]?.ToString()),
            ui?["QualityLevel"]?.ToObject<int?>(),
            Texts(ui?["DisplayTags"]),
            Texts(item["DropTags"]),
            place,
            place.Count > 0 ? SaveIcon(id, ui?["Icon"]?["AssetPathName"]?.ToString()) : null);
    }

    /// Next to the item: DA_UIMetaData_<same suffix>, else the only one in the folder.
    static string? MetadataOf(string id, List<string> nearby)
    {
        var name = "DA_UIMetaData_" + id["DA_Item_".Length..];
        return nearby.FirstOrDefault(k => Path.GetFileNameWithoutExtension(k) == name) ?? (nearby.Count == 1 ? nearby[0] : null);
    }

    JObject? Properties(string path, string type)
    {
        var found = provider.LoadPackage(path).GetExports().FirstOrDefault(e => e.ExportType == type);
        if (found is null) return null;
        return JObject.Parse(JsonConvert.SerializeObject(found))["Properties"] as JObject ?? new JObject();
    }

    static List<Placement> Placements(JObject item)
    {
        var places = new List<Placement>();
        foreach (var rule in item["StaticLootPlacement"] as JArray ?? [])
        {
            if (Tag(rule["SocketTag"]) is not { } socket) continue;
            var exclude = (rule["ExcludeTags"] as JArray ?? []).Select(t => t.Type == JTokenType.String ? t.ToString() : Tag(t));
            places.Add(new Placement(socket, exclude.OfType<string>().ToList()));
        }
        return places;
    }

    static string? Tag(JToken? token) => token?["TagName"]?.ToString() is { } tag && tag != "None" ? tag : null;

    static List<string>? Texts(JToken? tokens) => (tokens as JArray)?.Select(t => t.ToString()).ToList();

    /// Returns the id when there is an icon in the folder afterwards.
    string? SaveIcon(string id, string? texturePath)
    {
        if (string.IsNullOrEmpty(texturePath) || texturePath == "None") return null;
        var file = Path.Combine(iconDir, id + ".webp");
        if (!File.Exists(file)) ItemIcon.Save(provider, texturePath.Split('.')[0], file);
        return File.Exists(file) ? id : null;
    }
}
