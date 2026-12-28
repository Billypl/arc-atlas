// Level masks: for maps with more than one level image (Stella Montis, the Spaceport and Blue Gate undergrounds), where
// each image has a drawn floor plan and where it is empty background. scripts/loot_data/levels.py uses them to tell which
// level a loot spot is on. Reads the WebPs in public/maps (textures step of build_data.py), so no game files are needed.
//
// Output: {texture: {w, h, bits}}, a grid at most MaxCells on the long side; bits = base64 of the cells row by row,
// 1 bit each (most significant bit first), 1 = plan. A cell is plan when at least a third of its pixels are not
// transparent and not near black.
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using SkiaSharp;

static class LevelMasks
{
    const int MaxCells = 1024;

    public static void Run(string? outFile)
    {
        var maps = Path.Combine(Folders.Maps, "public/maps");
        outFile ??= Path.Combine(Folders.Maps, "cache/level-masks.json");
        Directory.CreateDirectory(Path.GetDirectoryName(outFile)!);
        var masks = new Dictionary<string, object>();
        foreach (var texture in LevelImages(Path.Combine(maps, "materials.json")))
        {
            using var bitmap = SKBitmap.Decode(Path.Combine(maps, texture + ".webp"));
            if (bitmap is null)
            {
                Console.Error.WriteLine($"{texture}: no image");
                continue;
            }
            masks[texture] = Mask(texture, bitmap);
        }
        File.WriteAllText(outFile, JsonConvert.SerializeObject(masks));
        Console.Error.WriteLine($"masks: {masks.Count} → {outFile}");
    }

    /// The images of the maps with an underground; with one level there is nothing to tell apart.
    static IEnumerable<string> LevelImages(string materialsFile)
    {
        foreach (var (_, material) in JObject.Parse(File.ReadAllText(materialsFile)))
        {
            if (material?["underground"]?.Type != JTokenType.String) continue;
            yield return (string)material["map"]!;
            yield return (string)material["underground"]!;
        }
    }

    static object Mask(string texture, SKBitmap bitmap)
    {
        var step = Math.Max(1, (int)Math.Ceiling(Math.Max(bitmap.Width, bitmap.Height) / (double)MaxCells));
        int w = (bitmap.Width + step - 1) / step, h = (bitmap.Height + step - 1) / step;
        var bits = new byte[(w * h + 7) / 8];
        for (var cell = 0; cell < w * h; cell++)
        {
            if (!IsPlan(bitmap, cell % w * step, cell / w * step, step)) continue;
            bits[cell >> 3] |= (byte)(0x80 >> (cell & 7));
        }
        Console.Error.WriteLine($"{texture}: {bitmap.Width}x{bitmap.Height} → {w}x{h}");
        return new { w, h, bits = Convert.ToBase64String(bits) };
    }

    static bool IsPlan(SKBitmap bitmap, int left, int top, int step)
    {
        int ink = 0, all = 0;
        for (var y = top; y < Math.Min(bitmap.Height, top + step); y++)
            for (var x = left; x < Math.Min(bitmap.Width, left + step); x++)
            {
                var color = bitmap.GetPixel(x, y);
                all++;
                if (color.Alpha > 40 && color.Red + color.Green + color.Blue > 60) ink++;
            }
        return ink * 3 >= all;
    }
}
