using CUE4Parse.FileProvider;
using Newtonsoft.Json;

/// Files and packages copied out of the paks as they are.
static class PackedFiles
{
    public static void List(IEnumerable<string> paths)
    {
        foreach (var path in paths) Console.WriteLine(path);
    }

    /// Packages as JSON. With the bytecode of blueprint functions (e.g. ModifyWeaponAttributes of the amplifications).
    public static void SaveJson(IFileProvider provider, IEnumerable<string> paths, string outDir)
    {
        provider.ReadScriptData = true;
        int saved = 0, failed = 0;
        foreach (var path in paths.Where(p => p.EndsWith(".uasset") || p.EndsWith(".umap")))
        {
            try
            {
                File.WriteAllText(MakePath(outDir, Path.ChangeExtension(path, ".json")), ToJson(provider, path));
                saved++;
            }
            catch (Exception e)
            {
                failed++;
                Console.Error.WriteLine($"{path}: {e.Message}");
            }
        }
        Console.Error.WriteLine($"exported {saved}, failed {failed}");
    }

    public static void Show(IFileProvider provider, string package) => Console.WriteLine(ToJson(provider, package));

    static string ToJson(IFileProvider provider, string package) =>
        JsonConvert.SerializeObject(provider.LoadPackage(package).GetExports(), Formatting.Indented);

    public static void SaveRaw(IFileProvider provider, IEnumerable<string> paths, string outDir)
    {
        var saved = 0;
        foreach (var path in paths)
        {
            File.WriteAllBytes(MakePath(outDir, path), provider.SaveAsset(path));
            saved++;
        }
        Console.Error.WriteLine($"saved {saved}");
    }

    public static void SaveOne(IFileProvider provider, string path, string outFile) =>
        File.WriteAllBytes(outFile, provider.SaveAsset(path));

    /// <outDir>/<path inside the paks>, with its folder made.
    public static string MakePath(string outDir, string path)
    {
        var file = Path.Combine(outDir, path);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        return file;
    }
}
