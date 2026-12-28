using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Texture;
using SkiaSharp;

/// retex: every texture of a folder exported again at the size it has, into another folder. Splits into parts that can
/// run side by side; a texture that is there already is skipped.
static class TexturesAgain
{
    public static void Run(IFileProvider provider, string dir, string outDir, int part, int parts)
    {
        Directory.CreateDirectory(outDir);
        var paths = PathsByName(provider);
        var files = Directory.GetFiles(dir, "*.webp").OrderBy(x => x, StringComparer.Ordinal).Where((_, i) => i % parts == part);
        var done = 0;
        foreach (var file in files)
        {
            var name = Path.GetFileNameWithoutExtension(file);
            var target = Path.Combine(outDir, name + ".webp");
            if (File.Exists(target)) continue;
            var isNormal = name.EndsWith("_n") && !paths.ContainsKey(name);
            if (!paths.TryGetValue(isNormal ? name[..^2] : name, out var candidates))
            {
                Console.WriteLine($"SKIP {name}: not found");
                continue;
            }
            if (candidates.Count > 1) Console.WriteLine($"PICK {name}: {string.Join(" ", candidates)}");
            try
            {
                Export(provider, candidates[0], SKBitmap.DecodeBounds(file), isNormal, target);
                done++;
            }
            catch (Exception e)
            {
                Console.WriteLine($"SKIP {name}: {e.Message}");
            }
        }
        Console.WriteLine($"retex part {part}: {done} done");
    }

    /// Packages by file name, the likeliest first. A patch pak lists a file twice.
    static Dictionary<string, List<string>> PathsByName(IFileProvider provider)
    {
        var anyCase = StringComparer.OrdinalIgnoreCase;
        return provider.Files.Keys.Where(k => k.EndsWith(".uasset", StringComparison.OrdinalIgnoreCase))
            .GroupBy(k => Path.GetFileNameWithoutExtension(k), anyCase)
            .ToDictionary(g => g.Key, g => g.Distinct(anyCase).OrderBy(Rank).ToList(), anyCase);
    }

    static int Rank(string path)
    {
        if (path.Contains("/Environment/")) return 0;
        return path.StartsWith("Engine") ? 2 : 1;
    }

    static void Export(IFileProvider provider, string path, SKImageInfo old, bool isNormal, string target)
    {
        var texture = provider.LoadPackage(path).GetExports().OfType<UTexture2D>().First();
        using var full = Pixels.Read(texture) ?? throw new Exception("cannot be decoded");
        using var small = Pixels.Shrink(full, old.Width, old.Height);
        using var result = isNormal ? Pixels.ToNormalMap(small) : small.Copy();
        if (!isNormal && old.AlphaType == SKAlphaType.Opaque) Pixels.MapAlpha(result, _ => 255);
        Pixels.SaveWebp(result, target, 90);
    }
}
