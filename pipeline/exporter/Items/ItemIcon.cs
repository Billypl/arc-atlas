using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Texture;
using SkiaSharp;

/// Icons of items as small WebPs. Their alpha is real transparency, so Skia may scale them.
static class ItemIcon
{
    const int Size = 96;

    /// Writes nothing when the package has no texture that can be decoded.
    public static void Save(IFileProvider provider, string package, string file)
    {
        var texture = provider.LoadPackage(package).GetExports().OfType<UTexture2D>().FirstOrDefault();
        if (texture is null || Pixels.ReadPng(texture) is not { } png) return;
        using var full = SKBitmap.Decode(png);
        using var small = full.Resize(new SKImageInfo(Size, Size), SKFilterQuality.High);
        Pixels.SaveWebp(small, file, 85);
    }
}
