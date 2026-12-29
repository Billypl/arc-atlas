using CUE4Parse.FileProvider;
using Newtonsoft.Json;

/// The sockets of static meshes, where parts of a blueprint attach: {mesh path: [socket]}.
static class Sockets
{
    public static void Run(IFileProvider provider, string listFile, string outFile)
    {
        var sockets = new Dictionary<string, object>();
        foreach (var path in GameFiles.ReadList(listFile))
        {
            try
            {
                sockets[path] = provider.LoadPackage(path.Split('#')[0]).GetExports().Where(e => e.ExportType.Contains("Socket")).ToList();
            }
            catch (Exception e)
            {
                Console.Error.WriteLine($"{path}: {e.Message}");
            }
        }
        File.WriteAllText(outFile, JsonConvert.SerializeObject(sockets));
        Console.Error.WriteLine($"sockets: {sockets.Count} meshes");
    }
}
