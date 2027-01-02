using System.Text.RegularExpressions;
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Material;
using CUE4Parse.UE4.Assets.Exports.Texture;
using Newtonsoft.Json;

/// matparams: what the renderer needs beyond the base colour, for decals and emissive masks.
///
/// <outDir>/m/<hash of the mesh>.params.json = {path, sections: [null | {name, textures: {param: texture},
/// scalars: {param: v}, vectors: {param: [r,g,b,a]}, switches: {param: bool}, blend, clip}]}. The nearest instance wins.
/// Textures (with alpha) go to <outDir>/t/<name>.webp. Only materials that match the filter.
static class MaterialParameters
{
    static readonly Regex Wanted = new(
        Environment.GetEnvironmentVariable("MATPARAMS_WANT")
            ?? @"Decal|Mural|Sticker|XEM|RaiderMark|M_PropPreset|TreeTrunk|M_Tarmac",
        RegexOptions.IgnoreCase);

    public static void Run(IFileProvider provider, string listFile, string outDir)
    {
        var textures = new TextureFolder(provider, outDir);
        int saved = 0, failed = 0;
        foreach (var path in GameFiles.ReadList(listFile))
        {
            try
            {
                var mesh = MeshSource.Load(provider, path);
                var sections = mesh.Sections
                    .Select(s => mesh.Material(s) is { } material ? Read(material, textures) : null).ToList();
                var file = Path.Combine(outDir, "m", AssetPath.Hash(path) + ".params.json");
                File.WriteAllText(file, JsonConvert.SerializeObject(new { path, sections }));
                saved++;
            }
            catch (Exception e)
            {
                failed++;
                Console.Error.WriteLine($"{path}: {e.Message}");
            }
        }
        Console.Error.WriteLine($"matparams: {saved} meshes, {failed} failed");
    }

    static object? Read(UMaterialInterface material, TextureFolder folder)
    {
        var chain = MaterialChain.Of(material).Take(12).ToList();
        if (!chain.Any(m => Wanted.IsMatch(m.Name))) return null;
        var textures = new Dictionary<string, string?>();
        var scalars = new Dictionary<string, float>();
        var vectors = new Dictionary<string, float[]>();
        var switches = new Dictionary<string, bool>();
        string? blend = null;
        float? clip = null;
        foreach (var instance in chain.OfType<UMaterialInstanceConstant>())
        {
            AddTextures(instance, textures, folder);
            foreach (var p in instance.ScalarParameterValues) scalars.TryAdd(p.ParameterInfo.Name.Text, p.ParameterValue);
            foreach (var p in instance.VectorParameterValues)
                if (p.ParameterValue is { } v) vectors.TryAdd(p.ParameterInfo.Name.Text, [v.R, v.G, v.B, v.A]);
            foreach (var p in instance.StaticParameters?.StaticSwitchParameters ?? [])
                switches.TryAdd(p.ParameterInfo.Name.Text, p.Value);
            if (instance.BasePropertyOverrides is not { } overrides) continue;
            if (overrides.bOverride_BlendMode) blend ??= overrides.BlendMode.ToString();
            if (overrides.bOverride_OpacityMaskClipValue) clip ??= overrides.OpacityMaskClipValue;
        }
        return new { name = $"{material.Name}|{chain[^1].Name}", textures, scalars, vectors, switches, blend, clip };
    }

    static void AddTextures(UMaterialInstanceConstant instance, Dictionary<string, string?> textures, TextureFolder folder)
    {
        foreach (var parameter in instance.TextureParameterValues)
        {
            var name = parameter.ParameterInfo.Name.Text;
            if (textures.ContainsKey(name)) continue;
            var texture = MaterialChain.TryLoad<UTexture2D>(parameter.ParameterValue);
            textures[name] = texture is null ? null : folder.SaveParameter(texture);
        }
    }
}
