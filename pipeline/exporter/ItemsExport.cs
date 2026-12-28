// Items for "search by item" (issue #12): every DA_Item_* with where it can be placed in socket containers, plus its
// UI metadata (name key, quality, category tags, icon), and the icons of the items that can be placed as small WebPs.
//   dotnet run --project ../exporter -- items [outFile] [iconDir]   (cache/items-raw.json, public/icons)
//
// The link item → container is the item's own `StaticLootPlacement[] {SocketTag, ExcludeTags}`: it can appear in a
// socket container whose tag is SocketTag or a child of it, unless an ExcludeTag matches. There are no odds in client
// data: the tables and the LootPlacementHandler that weigh them are cooked out of the client (docs/PIPELINE.md §2b).
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Texture;
using CUE4Parse_Conversion.Textures;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using SkiaSharp;

static class ItemsExport
{
    const int ICON = 96;

    static JObject? Props(IFileProvider p, string path, string type)
    {
        var e = p.LoadPackage(path).GetExports().FirstOrDefault(x => x.ExportType == type);
        return e is null ? null : JObject.Parse(JsonConvert.SerializeObject(e))["Properties"] as JObject ?? new JObject();
    }

    static string? Tag(JToken? t) => t?["TagName"]?.ToString() is { } s && s != "None" ? s : null;

    public static void Run(IFileProvider provider, string repo, string? outFile, string? iconDir)
    {
        outFile ??= Path.Combine(repo, "cache/items-raw.json");
        iconDir ??= Path.Combine(repo, "public/icons");
        Directory.CreateDirectory(Path.GetDirectoryName(outFile)!);
        Directory.CreateDirectory(iconDir);
        var files = provider.Files.Keys.Where(k => k.EndsWith(".uasset")).ToList();
        var uiByDir = files.Where(k => Path.GetFileName(k).StartsWith("DA_UIMetaData_"))
            .GroupBy(k => Path.GetDirectoryName(k)!).ToDictionary(g => g.Key, g => g.ToList());
        var items = new List<object>();
        int icons = 0, failed = 0;
        foreach (var path in files.Where(k => Path.GetFileName(k).StartsWith("DA_Item_")).OrderBy(k => k))
        {
            try
            {
                var p = Props(provider, path, "ItemDataAsset");
                if (p is null) continue;
                var place = (p["StaticLootPlacement"] as JArray ?? new JArray())
                    .Select(s => new { socket = Tag(s["SocketTag"]), exclude = (s["ExcludeTags"] as JArray ?? new JArray()).Select(x => x.Type == JTokenType.String ? x.ToString() : Tag(x)).Where(x => x != null).ToList() })
                    .Where(s => s.socket != null).ToList();
                // the UI metadata sits next to the item (DA_UIMetaData_<same suffix>, else the only one in the folder)
                var dir = Path.GetDirectoryName(path)!;
                var suffix = Path.GetFileNameWithoutExtension(path)["DA_Item_".Length..];
                var cands = uiByDir.GetValueOrDefault(dir) ?? new List<string>();
                var uiPath = cands.FirstOrDefault(k => Path.GetFileNameWithoutExtension(k) == "DA_UIMetaData_" + suffix)
                             ?? (cands.Count == 1 ? cands[0] : null);
                var ui = uiPath is null ? null : Props(provider, uiPath, "UIGameplayItemMetaDataItem");
                var name = ui?["ItemName"];
                var id = Path.GetFileNameWithoutExtension(path);
                string? icon = null;
                var iconPath = ui?["Icon"]?["AssetPathName"]?.ToString();
                if (place.Count > 0 && !string.IsNullOrEmpty(iconPath) && iconPath != "None")
                {
                    var dst = Path.Combine(iconDir, id + ".webp");
                    if (!File.Exists(dst))
                    {
                        var pkg = iconPath.Split('.')[0];
                        var tex = provider.LoadPackage(pkg).GetExports().OfType<UTexture2D>().FirstOrDefault();
                        var img = tex?.Decode(new CUE4Parse_Conversion.Options.ExportOptions());
                        if (img != null)
                        {
                            using var bmp = SKBitmap.Decode(img.Encode(new CUE4Parse_Conversion.Options.ExportOptions(), out _));
                            using var small = bmp.Resize(new SKImageInfo(ICON, ICON), SKFilterQuality.High);
                            using var webp = small.Encode(SKEncodedImageFormat.Webp, 85);
                            File.WriteAllBytes(dst, webp.ToArray());
                        }
                    }
                    if (File.Exists(dst)) { icon = id; icons++; }
                }
                items.Add(new
                {
                    id,
                    name = name is null ? null : new { table = name["TableId"]?.ToString(), key = name["Key"]?.ToString(), source = name["SourceString"]?.ToString() },
                    quality = ui?["QualityLevel"]?.ToObject<int?>(),
                    display = (ui?["DisplayTags"] as JArray)?.Select(x => x.ToString()).ToList(),
                    drop = (p["DropTags"] as JArray)?.Select(x => x.ToString()).ToList(),
                    place,
                    icon,
                });
            }
            catch (Exception e) { failed++; Console.Error.WriteLine($"{path}: {e.Message}"); }
        }
        File.WriteAllText(outFile, JsonConvert.SerializeObject(items));
        Console.Error.WriteLine($"items: {items.Count} ({items.Count(i => ((dynamic)i).place.Count > 0)} placeable), {icons} icons, {failed} failed → {outFile}");
    }
}
