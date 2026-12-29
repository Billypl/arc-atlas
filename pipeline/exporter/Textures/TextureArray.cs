using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Texture;

/// A texture array (e.g. TA_South_Base_Detail_01, the rock detail set) → one WebP per slice: <outDir>/t/<name>_<i>.webp
static class TextureArray
{
    public static void Run(IFileProvider provider, string path, string outDir)
    {
        var folder = new TextureFolder(provider, outDir);
        var array = provider.LoadPackageObject<UTexture2DArray>(AssetPath.Object(path));
        var slices = Pixels.ReadArray(array) ?? [];
        Console.Error.WriteLine($"{array.Name}: {slices.Length} slices");
        for (var i = 0; i < slices.Length; i++)
        {
            if (slices[i] is not { } slice) continue;
            using var bitmap = Pixels.Decode(Pixels.ToPng(slice));
            Pixels.SaveWebp(bitmap, folder.PathOf($"{array.Name}_{i}"), 92);
            Console.Error.WriteLine($"  {i}: {bitmap.Width}x{bitmap.Height}");
        }
    }
}
