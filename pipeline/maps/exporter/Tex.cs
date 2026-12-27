using CUE4Parse.UE4.Assets.Exports.Texture;
using CUE4Parse.FileProvider;
using CUE4Parse_Conversion.Options;
using CUE4Parse_Conversion.Textures;
using SkiaSharp;

// The game packs height, roughness, metal … into the alpha of colour and normal maps. SKBitmap.Decode(bytes) multiplies
// the colours by that alpha: dark ground, black stones, coloured dots and black blocks on rocks, normal maps all green.
static class Tex
{
    public static SKBitmap Decode(byte[] data)
    {
        using var codec = SKCodec.Create(new MemoryStream(data));
        var bmp = SKBitmap.Decode(codec, new SKImageInfo(codec.Info.Width, codec.Info.Height, SKColorType.Rgba8888, SKAlphaType.Unpremul));
        // alpha 0 → 1: the WebP encoder throws away the colours of fully transparent pixels
        var px = bmp.GetPixelSpan();
        unsafe
        {
            var p = (byte*)bmp.GetPixels();
            for (long i = 3; i < (long)bmp.Width * bmp.Height * 4; i += 4) if (p[i] == 0) p[i] = 1;
        }
        return bmp;
    }

    // area average on the raw channels: Skia's scaler weighs colours by alpha
    public static SKBitmap Shrink(SKBitmap src, int w, int h)
    {
        w = Math.Max(1, w); h = Math.Max(1, h);
        var dst = new SKBitmap(new SKImageInfo(w, h, SKColorType.Rgba8888, SKAlphaType.Unpremul));
        unsafe
        {
            byte* s = (byte*)src.GetPixels(), d = (byte*)dst.GetPixels();
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++)
                {
                    int x0 = (int)((long)x * src.Width / w), x1 = Math.Max(x0 + 1, (int)((long)(x + 1) * src.Width / w));
                    int y0 = (int)((long)y * src.Height / h), y1 = Math.Max(y0 + 1, (int)((long)(y + 1) * src.Height / h));
                    long r = 0, g = 0, b = 0, a = 0, n = (long)(x1 - x0) * (y1 - y0);
                    for (int v = y0; v < y1; v++)
                    {
                        byte* q = s + (long)v * src.RowBytes + x0 * 4;
                        for (int u = x0; u < x1; u++, q += 4) { r += q[0]; g += q[1]; b += q[2]; a += q[3]; }
                    }
                    byte* o = d + (long)y * dst.RowBytes + x * 4;
                    o[0] = (byte)((r + n / 2) / n); o[1] = (byte)((g + n / 2) / n); o[2] = (byte)((b + n / 2) / n); o[3] = (byte)Math.Max(1, (a + n / 2) / n);
                }
        }
        return dst;
    }

    // XY in RG (DirectX green) → plain OpenGL normal map
    public static SKBitmap NormalMap(SKBitmap small)
    {
        var o = new SKBitmap(small.Width, small.Height, SKColorType.Rgba8888, SKAlphaType.Opaque);
        for (int y = 0; y < small.Height; y++)
            for (int x = 0; x < small.Width; x++)
            {
                var c = small.GetPixel(x, y);
                double nx = c.Red / 127.5 - 1, ny = c.Green / 127.5 - 1;
                double nz = Math.Sqrt(Math.Max(0, 1 - nx * nx - ny * ny));
                o.SetPixel(x, y, new SKColor(c.Red, (byte)(255 - c.Green), (byte)Math.Round((nz * 0.5 + 0.5) * 255)));
            }
        return o;
    }

    // retex <t dir> <out dir> <part> <parts>: every texture of the folder exported again at the size it has
    public static void Again(IFileProvider provider, string dir, string outDir, int part, int parts)
    {
        Directory.CreateDirectory(outDir);
        var opts = new ExportOptions();
        var byName = provider.Files.Keys.Where(k => k.EndsWith(".uasset", StringComparison.OrdinalIgnoreCase))
            .GroupBy(k => Path.GetFileNameWithoutExtension(k), StringComparer.OrdinalIgnoreCase).ToDictionary(g => g.Key, g => g.Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(k => k.Contains("/Environment/") ? 0 : k.StartsWith("Engine") ? 2 : 1).ToList(), StringComparer.OrdinalIgnoreCase);  // a patch pak lists a file twice
        int ok = 0, i = 0;
        foreach (var f in Directory.GetFiles(dir, "*.webp").OrderBy(x => x, StringComparer.Ordinal))
        {
            if (i++ % parts != part) continue;
            var name = Path.GetFileNameWithoutExtension(f);
            if (File.Exists(Path.Combine(outDir, name + ".webp"))) continue;
            var normal = name.EndsWith("_n") && !byName.ContainsKey(name);
            var src = normal ? name[..^2] : name;
            if (!byName.TryGetValue(src, out var c)) { Console.WriteLine($"SKIP {name}: not found"); continue; }
            if (c.Count > 1) Console.WriteLine($"PICK {name}: {string.Join(" ", c)}");
            try
            {
                var t = provider.LoadPackage(c[0]).GetExports().OfType<UTexture2D>().First();
                var info = SKBitmap.DecodeBounds(f);
                using var bmp = Decode(t.Decode(opts)!.Encode(opts, out _));
                using var small = Shrink(bmp, info.Width, info.Height);
                using var res = normal ? NormalMap(small) : small.Copy();
                if (!normal && info.AlphaType == SKAlphaType.Opaque) unsafe
                {
                    var p = (byte*)res.GetPixels();
                    for (long k = 3; k < (long)res.Width * res.Height * 4; k += 4) p[k] = 255;
                }
                using var webp = res.Encode(SKEncodedImageFormat.Webp, 90);
                File.WriteAllBytes(Path.Combine(outDir, name + ".webp"), webp.ToArray());
                ok++;
            }
            catch (Exception e) { Console.WriteLine($"SKIP {name}: {e.Message}"); }
        }
        Console.WriteLine($"retex part {part}: {ok} done");
    }
}
