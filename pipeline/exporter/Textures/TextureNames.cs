using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Texture;

/// Names of the exported texture files. Usually the name of the texture itself. The game uses some names twice or more, in
/// different folders; such a texture gets the hash of its path in front: 1a2b3c4d-T_Concrete_Wall_05_CR. In front, because
/// the renderer tells the kind of a texture by the end of its name (_CR, _NXX, _n).
sealed class TextureNames
{
    const int HashLength = 8;

    readonly IFileProvider provider;
    readonly Dictionary<string, List<string>> pathsByName;

    public TextureNames(IFileProvider provider)
    {
        this.provider = provider;
        var anyCase = StringComparer.OrdinalIgnoreCase;
        // a patch pak lists a file twice, hence Distinct
        pathsByName = provider.Files.Keys.Where(k => k.EndsWith(".uasset", StringComparison.OrdinalIgnoreCase))
            .GroupBy(k => Path.GetFileNameWithoutExtension(k), anyCase)
            .ToDictionary(g => g.Key, g => g.Distinct(anyCase).ToList(), anyCase);
    }

    public string Of(UTexture2D texture)
    {
        if (!IsShared(texture.Name)) return texture.Name;
        var package = texture.Owner?.Name ?? throw new Exception($"{texture.Name}: no package, and the name is used twice");
        var file = provider.FixPath(package);  // /Game/A/T_B → PioneerGame/Content/A/T_B.uasset, as in the list of files
        var path = pathsByName[texture.Name].Find(p => p.Equals(file, StringComparison.OrdinalIgnoreCase));
        return WithHash(path ?? throw new Exception($"{package}: not among the files"), texture.Name);
    }

    /// The package of an exported texture; null when there is none, or when the name alone does not tell which one it is.
    public string? PathOf(string exported)
    {
        if (pathsByName.TryGetValue(exported, out var paths)) return paths.Count == 1 ? paths[0] : null;
        var name = exported[(exported.IndexOf('-') + 1)..];
        return pathsByName.GetValueOrDefault(name)?.Find(p => WithHash(p, name) == exported);
    }

    /// True for the name of a texture (or of its normal map) that needs the hash and has none: from an older export.
    public bool IsAmbiguous(string exported) =>
        IsShared(exported) || exported.EndsWith("_n") && !pathsByName.ContainsKey(exported) && IsShared(exported[..^2]);

    bool IsShared(string name) => pathsByName.TryGetValue(name, out var paths) && paths.Count > 1;

    static string WithHash(string path, string name) => $"{AssetPath.Hash(WithoutExtension(path))[..HashLength]}-{name}";

    static string WithoutExtension(string path) => path[..path.LastIndexOf('.')];
}
