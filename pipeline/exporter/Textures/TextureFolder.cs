using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Texture;
using SkiaSharp;

/// The textures of an export: <outDir>/t/<name>.webp, the name from TextureNames. Each is written once; a file that is
/// there already is kept.
/// The methods return the name for the .json of the mesh, or null when the texture could not be read.
sealed class TextureFolder
{
    const int UsualSize = 512;

    readonly string folder;
    readonly TextureNames names;
    readonly HashSet<string> seen = new(StringComparer.OrdinalIgnoreCase);

    public TextureFolder(IFileProvider provider, string outDir)
    {
        names = new TextureNames(provider);
        folder = Path.Combine(outDir, "t");
        Directory.CreateDirectory(folder);
    }

    public string PathOf(string name) => Path.Combine(folder, name + ".webp");

    /// See TextureNames.IsAmbiguous.
    public bool IsAmbiguous(string name) => names.IsAmbiguous(name);

    bool IsMissing(string name) => seen.Add(name) && !File.Exists(PathOf(name));

    /// Asked for a larger one than usual, it replaces the file of an earlier run.
    public string? SaveBaseColor(UTexture2D texture, int maxSize = UsualSize)
    {
        var name = names.Of(texture);
        if (!seen.Add(name) || File.Exists(PathOf(name)) && maxSize <= UsualSize) return name;
        try
        {
            Write(texture, name, maxSize, 80);
            return name;
        }
        catch (Exception e)
        {
            Console.Error.WriteLine($"tex {name}: {e.Message}");
            return null;
        }
    }

    /// As a plain OpenGL normal map: <name>_n.webp.
    public string? SaveNormal(UTexture2D texture)
    {
        var name = names.Of(texture) + "_n";
        try
        {
            return !IsMissing(name) || Write(texture, name, UsualSize, 90, Pixels.ToNormalMap) ? name : null;
        }
        catch (Exception e)
        {
            Console.Error.WriteLine($"normal {texture.Name}: {e.Message}");
            return null;
        }
    }

    /// A texture named by a material parameter.
    public string? SaveParameter(UTexture2D texture)
    {
        try
        {
            return Save(texture, 1024, 88);
        }
        catch (Exception e)
        {
            Console.Error.WriteLine($"tex {texture.Name}: {e.Message}");
            return null;
        }
    }

    /// The same without a net: an unreadable texture stops the export of the mesh or tile.
    public string? Save(UTexture2D texture, int maxSize, int quality, Func<SKBitmap, SKBitmap>? finish = null)
    {
        var name = names.Of(texture);
        return !IsMissing(name) || Write(texture, name, maxSize, quality, finish) ? name : null;
    }

    /// False when the library cannot decode the texture.
    bool Write(UTexture2D texture, string name, int maxSize, int quality, Func<SKBitmap, SKBitmap>? finish = null)
    {
        using var full = Pixels.Read(texture);
        if (full is null) return false;
        using var small = Pixels.Fit(full, maxSize);
        using var finished = finish?.Invoke(small);
        Pixels.SaveWebp(finished ?? small, PathOf(name), quality);
        return true;
    }
}
