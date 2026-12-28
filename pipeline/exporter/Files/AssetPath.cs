using System.Security.Cryptography;
using System.Text;

/// Asset paths as the game writes them: /Game/<folders>/<name>.
static class AssetPath
{
    /// The object with the name of its package: /Game/A/SM_B → /Game/A/SM_B.SM_B
    public static string Object(string path) => $"{path}.{Name(path)}";

    public static string Name(string path) => path.Split('/')[^1];

    /// The name of the exported files of an asset; scripts/blender/assets.py makes the same one.
    public static string Hash(string path)
    {
        var bytes = SHA1.HashData(Encoding.UTF8.GetBytes(path.ToLowerInvariant()));
        return Convert.ToHexString(bytes)[..16].ToLowerInvariant();
    }
}
