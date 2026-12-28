// The packed files of the game (it does not have to run), read with CUE4Parse.
//
// AES key, .usmap and the Oodle/Zlib libraries come from the folder ARC_KEYS, the paks from ARC_PAKS. Both default to the
// frozen copy of build 26619995, so a game update does not change the data under us. To read the installed game, set
// ARC_PAKS to its Paks folder and ARC_KEYS to pipeline/datamine/keys with the new key.
using System.Text.RegularExpressions;
using CUE4Parse.Compression;
using CUE4Parse.Encryption.Aes;
using CUE4Parse.FileProvider;
using CUE4Parse.GameTypes.Theia.FileProvider;
using CUE4Parse.MappingsProvider.Usmap;
using CUE4Parse.UE4.Objects.Core.Misc;
using CUE4Parse.UE4.Versions;

static class GameFiles
{
    const string FrozenBuild = "/mnt/d/ArcRaiders-backup/build-26619995";

    public static async Task<IFileProvider> Open()
    {
        var keys = Path.GetFullPath(Environment.GetEnvironmentVariable("ARC_KEYS") ?? $"{FrozenBuild}/keys");
        var paks = Environment.GetEnvironmentVariable("ARC_PAKS") ?? $"{FrozenBuild}/Paks";
        await OodleHelper.InitializeAsync(Path.Combine(keys, OodleHelper.OodleFileName));
        await ZlibHelper.InitializeAsync(Path.Combine(keys, ZlibHelper.DllName));

        // Embark encrypts pages of the paks on top of the usual encryption; only this provider reads them
        var version = new VersionContainer(EGame.GAME_ArcRaiders);
        var provider = new TheiaFileProvider(paks, SearchOption.TopDirectoryOnly, version, StringComparer.OrdinalIgnoreCase);
        provider.MappingsContainer = new FileUsmapTypeMappingsProvider(Path.Combine(keys, "ArcRaiders.usmap"));
        provider.Initialize();
        var archives = provider.SubmitKey(new FGuid(), new FAesKey(ReadKey(Path.Combine(keys, "aes.txt"))));
        Console.Error.WriteLine($"mounted {archives} archives, {provider.Files.Count} files");
        return provider;
    }

    static string ReadKey(string path)
    {
        var key = File.ReadAllText(path).Trim();
        return key.StartsWith("0x") ? key : "0x" + key;
    }

    /// The files a command works on: a regular expression on the path, or @list, a text file with exact paths.
    public static List<string> Select(IFileProvider provider, string? pattern)
    {
        pattern ??= ".";
        if (pattern.StartsWith('@'))
        {
            var wanted = ReadList(pattern[1..]).ToHashSet(StringComparer.OrdinalIgnoreCase);
            return provider.Files.Keys.Where(wanted.Contains).OrderBy(k => k).ToList();
        }
        var regex = new Regex(pattern, RegexOptions.IgnoreCase);
        return provider.Files.Keys.Where(k => regex.IsMatch(k)).OrderBy(k => k).ToList();
    }

    /// A text file with one entry per line; empty lines do not count.
    public static IEnumerable<string> ReadList(string path) =>
        File.ReadAllLines(path).Select(l => l.Trim()).Where(l => l.Length > 0);
}
