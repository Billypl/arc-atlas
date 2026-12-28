// Level masks: for maps with more than one level image (Stella Montis, the Spaceport and Blue Gate undergrounds), where
// each image has a drawn floor plan and where it is empty background. scripts/loot_data/levels.py uses them to tell which
// level a loot spot is on. Reads the WebPs in public/maps (textures step of build_data.py), so no game files are needed.
//
// Output: {texture: {w, h, bits}}, a grid at most MAX cells on the long side; bits = base64 of the cells row by row,
// 1 bit each (most significant bit first), 1 = plan. A cell is plan when at least a third of its pixels are not
// transparent and not near black.
using SkiaSharp;

static class LevelMasks
{
    const int MAX = 1024;

    public static void Run(string repo, string? outFile)
    {
        var maps = Path.Combine(repo, "public/maps");
        outFile ??= Path.Combine(repo, "cache/level-masks.json");
        Directory.CreateDirectory(Path.GetDirectoryName(outFile)!);
        var mats = Newtonsoft.Json.Linq.JObject.Parse(File.ReadAllText(Path.Combine(maps, "materials.json")));
        var res = new Dictionary<string, object>();
        foreach (var (_, m) in mats)
        {
            if (m?["underground"]?.Type != Newtonsoft.Json.Linq.JTokenType.String) continue;  // one level: nothing to tell apart
            foreach (var tex in new[] { (string)m["map"]!, (string)m["underground"]! })
            {
                using var bmp = SKBitmap.Decode(Path.Combine(maps, tex + ".webp"));
                if (bmp is null) { Console.Error.WriteLine($"{tex}: no image"); continue; }
                var step = Math.Max(1, (int)Math.Ceiling(Math.Max(bmp.Width, bmp.Height) / (double)MAX));
                int w = (bmp.Width + step - 1) / step, h = (bmp.Height + step - 1) / step;
                var bits = new byte[(w * h + 7) / 8];
                for (var cy = 0; cy < h; cy++)
                for (var cx = 0; cx < w; cx++)
                {
                    int ink = 0, all = 0;
                    for (var y = cy * step; y < Math.Min(bmp.Height, (cy + 1) * step); y++)
                    for (var x = cx * step; x < Math.Min(bmp.Width, (cx + 1) * step); x++)
                    {
                        var c = bmp.GetPixel(x, y);
                        all++;
                        if (c.Alpha > 40 && c.Red + c.Green + c.Blue > 60) ink++;
                    }
                    if (ink * 3 >= all) { var i = cy * w + cx; bits[i >> 3] |= (byte)(0x80 >> (i & 7)); }
                }
                res[tex] = new { w, h, bits = Convert.ToBase64String(bits) };
                Console.Error.WriteLine($"{tex}: {bmp.Width}x{bmp.Height} → {w}x{h}");
            }
        }
        File.WriteAllText(outFile, Newtonsoft.Json.JsonConvert.SerializeObject(res));
        Console.Error.WriteLine($"masks: {res.Count} → {outFile}");
    }
}
