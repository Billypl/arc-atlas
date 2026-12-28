using CUE4Parse.UE4.Assets.Exports.Texture;
using CUE4Parse_Conversion.Options;
using CUE4Parse_Conversion.Textures;
using SkiaSharp;

/// Game textures as raw pixels.
///
/// The game packs height, roughness, metal … into the alpha of colour and normal maps. SKBitmap.Decode(bytes) multiplies
/// the colours by that alpha: dark ground, black stones, coloured dots and black blocks on rocks, normal maps all green.
static class Pixels
{
    static readonly ExportOptions Options = new();  // PNG by default

    /// Null when the library cannot decode the texture.
    public static byte[]? ReadPng(UTexture2D texture) => texture.Decode(Options) is { } image ? ToPng(image) : null;

    public static SKBitmap? Read(UTexture2D texture) => ReadPng(texture) is { } png ? Decode(png) : null;

    /// With the alpha as it is in the game, 0 included: for textures whose alpha is data of its own.
    public static SKBitmap? ReadRaw(UTexture2D texture) => ReadPng(texture) is { } png ? DecodeRaw(png) : null;

    public static byte[] ToPng(CTexture image) => image.Encode(Options, out _);

    public static CTexture[]? ReadArray(UTexture2DArray textures) => textures.DecodeTextureArray(Options);

    static SKBitmap DecodeRaw(byte[] png)
    {
        using var codec = SKCodec.Create(new MemoryStream(png));
        var size = new SKImageInfo(codec.Info.Width, codec.Info.Height, SKColorType.Rgba8888, SKAlphaType.Unpremul);
        return SKBitmap.Decode(codec, size);
    }

    public static SKBitmap Decode(byte[] png)
    {
        var bitmap = DecodeRaw(png);
        // alpha 0 → 1: the WebP encoder throws away the colours of fully transparent pixels
        MapAlpha(bitmap, alpha => alpha == 0 ? (byte)1 : alpha);
        return bitmap;
    }

    public static unsafe void MapAlpha(SKBitmap bitmap, Func<byte, byte> change)
    {
        bitmap.GetPixelSpan();
        var pixels = (byte*)bitmap.GetPixels();
        for (long i = 3; i < (long)bitmap.Width * bitmap.Height * 4; i += 4) pixels[i] = change(pixels[i]);
    }

    /// The same picture, at most maxSize pixels on its longer side.
    public static SKBitmap Fit(SKBitmap source, int maxSize)
    {
        var scale = Math.Min(1.0, (double)maxSize / Math.Max(source.Width, source.Height));
        return scale < 1 ? Shrink(source, (int)(source.Width * scale), (int)(source.Height * scale)) : source.Copy();
    }

    /// Area average on the raw channels: Skia's scaler weighs colours by alpha.
    public static unsafe SKBitmap Shrink(SKBitmap source, int width, int height)
    {
        width = Math.Max(1, width);
        height = Math.Max(1, height);
        var result = new SKBitmap(new SKImageInfo(width, height, SKColorType.Rgba8888, SKAlphaType.Unpremul));
        var from = (byte*)source.GetPixels();
        var to = (byte*)result.GetPixels();
        for (var y = 0; y < height; y++)
        {
            var rows = Span(y, height, source.Height);
            for (var x = 0; x < width; x++)
            {
                var pixel = to + (long)y * result.RowBytes + x * 4;
                Average(from, source.RowBytes, Span(x, width, source.Width), rows, pixel);
            }
        }
        return result;
    }

    /// The source rows (or columns) that make up row number i of the smaller picture.
    static (int Start, int End) Span(int i, int size, int sourceSize)
    {
        var start = (int)((long)i * sourceSize / size);
        return (start, Math.Max(start + 1, (int)((long)(i + 1) * sourceSize / size)));
    }

    static unsafe void Average(byte* from, int rowBytes, (int Start, int End) columns, (int Start, int End) rows, byte* to)
    {
        long red = 0, green = 0, blue = 0, alpha = 0;
        for (var y = rows.Start; y < rows.End; y++)
        {
            var pixel = from + (long)y * rowBytes + columns.Start * 4;
            for (var x = columns.Start; x < columns.End; x++, pixel += 4)
            {
                red += pixel[0];
                green += pixel[1];
                blue += pixel[2];
                alpha += pixel[3];
            }
        }
        var count = (long)(columns.End - columns.Start) * (rows.End - rows.Start);
        to[0] = (byte)((red + count / 2) / count);
        to[1] = (byte)((green + count / 2) / count);
        to[2] = (byte)((blue + count / 2) / count);
        to[3] = (byte)Math.Max(1, (alpha + count / 2) / count);
    }

    /// Embark's normal maps have X and Y in red and green, with DirectX green → a plain OpenGL normal map.
    public static SKBitmap ToNormalMap(SKBitmap source)
    {
        var result = new SKBitmap(source.Width, source.Height, SKColorType.Rgba8888, SKAlphaType.Opaque);
        for (var y = 0; y < source.Height; y++)
            for (var x = 0; x < source.Width; x++)
            {
                var color = source.GetPixel(x, y);
                double nx = color.Red / 127.5 - 1, ny = color.Green / 127.5 - 1;
                var nz = Math.Sqrt(Math.Max(0, 1 - nx * nx - ny * ny));
                var blue = (byte)Math.Round((nz * 0.5 + 0.5) * 255);
                result.SetPixel(x, y, new SKColor(color.Red, (byte)(255 - color.Green), blue));
            }
        return result;
    }

    public static void SaveWebp(SKBitmap bitmap, string path, int quality)
    {
        using var webp = bitmap.Encode(SKEncodedImageFormat.Webp, quality);
        File.WriteAllBytes(path, webp.ToArray());
    }
}
