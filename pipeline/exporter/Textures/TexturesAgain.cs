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
        var names = new TextureNames(provider);
        var files = Directory.GetFiles(dir, "*.webp").OrderBy(x => x, StringComparer.Ordinal).Where((_, i) => i % parts == part);
        var done = 0;
        foreach (var file in files)
        {
            var name = Path.GetFileNameWithoutExtension(file);
            var target = Path.Combine(outDir, name + ".webp");
            if (File.Exists(target)) continue;
            var path = names.PathOf(name);
            var isNormal = path is null && name.EndsWith("_n");
            if (isNormal) path = names.PathOf(name[..^2]);
            if (path is null)
            {
                Console.WriteLine($"SKIP {name}: not found, or the game has two (then export its meshes again)");
                continue;
            }
            try
            {
                Export(provider, path, SKBitmap.DecodeBounds(file), isNormal, target);
                done++;
            }
            catch (Exception e)
            {
                Console.WriteLine($"SKIP {name}: {e.Message}");
            }
        }
        Console.WriteLine($"retex part {part}: {done} done");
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
