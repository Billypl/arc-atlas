// Static mesh export for the 3D spot renders.
// Per mesh: <out>/m/<hash>.bin  = [u32 vertCount][u32 indexCount][f32 pos*3][f32 nrm*3][f32 uv*2][u32 idx]
//           <out>/m/<hash>.json = {path, bounds:{min,max}, sections:[{first,count,mat}], materials:[texName|null]}
//           <out>/t/<name>.webp = base-colour textures (≤ 512 px)
using System.Security.Cryptography;
using System.Text;
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Material;
using CUE4Parse.UE4.Assets.Exports.StaticMesh;
using CUE4Parse.UE4.Assets.Exports.Texture;
using CUE4Parse_Conversion.Meshes;
using CUE4Parse_Conversion.Dto;
using CUE4Parse_Conversion.Options;
using CUE4Parse_Conversion.Textures;
using Newtonsoft.Json;
using SkiaSharp;

static class MeshExport
{
    static readonly string[] ColorParams = { "BaseColor", "Base Color", "Color Base", "Diffuse", "Albedo", "Color", "BC", "Layer01_Color" };
    static readonly System.Text.RegularExpressions.Regex BaseCr = new(@"^(1\.\s*Material CR|0\.\s*CS|Base_Material_CR|CR|CR Texture|Material CR)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    static readonly System.Text.RegularExpressions.Regex AnyCr = new(@"(^|[\s_.])CR(\s*Texture)?$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    static readonly System.Text.RegularExpressions.Regex Layer = new(@"Overlay|Wear|Breakup|Decal|Detail", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

    public static string Hash(string s) => Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(s.ToLowerInvariant())))[..16].ToLowerInvariant();

    public static void Run(IFileProvider provider, string listFile, string outDir)
    {
        var opts = new ExportOptions();
        Directory.CreateDirectory(Path.Combine(outDir, "m"));
        Directory.CreateDirectory(Path.Combine(outDir, "t"));
        var texDone = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        int ok = 0, skip = 0, bad = 0;
        foreach (var path in File.ReadAllLines(listFile).Select(l => l.Trim()).Where(l => l.Length > 0))
        {
            var h = Hash(path);
            var meta = Path.Combine(outDir, "m", h + ".json");
            if (File.Exists(meta) && File.ReadAllText(meta).Contains("\"lidar\"")) { skip++; continue; }
            try
            {
                var sm = provider.LoadPackageObject<UStaticMesh>(path + "." + path.Split('/')[^1]);
                if (!sm.TryConvert(out StaticMeshDto cm, EMeshQuality.Highest) || cm.LODs.Count == 0) throw new Exception("no LOD");
                var lod = cm.LODs[0];
                var verts = lod.Vertices;
                var idx = lod.Indices;
                using (var bw = new BinaryWriter(File.Create(Path.Combine(outDir, "m", h + ".bin"))))
                {
                    bw.Write((uint)verts.Length);
                    bw.Write((uint)idx.Length);
                    foreach (var v in verts) { bw.Write(v.Position.X); bw.Write(v.Position.Y); bw.Write(v.Position.Z); }
                    foreach (var v in verts) { bw.Write(v.Normal.X); bw.Write(v.Normal.Y); bw.Write(v.Normal.Z); }
                    foreach (var v in verts) { bw.Write(v.Uv.U); bw.Write(v.Uv.V); }
                    for (int i = 0; i < idx.Length; i++) bw.Write((uint)idx[i]);
                }
                var mats = new List<string?>();
                var misses = new List<string>();
                var matNames = new List<string?>();
                var normals = new List<string?>();
                var lidar = new List<string?>();
                foreach (var sec in lod.Sections)
                {
                    var mi = sec.MaterialIndex >= 0 && sec.MaterialIndex < cm.Materials.Length ? cm.Materials[sec.MaterialIndex].Material : null;
                    UMaterialInterface? mat = null;
                    try { mat = mi?.Load<UMaterialInterface>(); } catch { }
                    var tn = mat is null ? null : ExportBaseColor(mat, outDir, texDone, opts);
                    // backdrop meshes: the texture may be the parent material's own; its name follows the mesh's
                    if (tn is null && path.Contains("/Backdrop/"))
                    {
                        var want = "_" + path.Split('/')[^1].Split('_', 3)[^1];  // SM_TBG_BackdropMesh_01_A → _BackdropMesh_01_A
                        var f = provider.Files.Keys.FirstOrDefault(k => k.StartsWith(path[1..path.LastIndexOf('/')].Replace("Game/", "PioneerGame/Content/"), StringComparison.OrdinalIgnoreCase) && System.Text.RegularExpressions.Regex.IsMatch(k, System.Text.RegularExpressions.Regex.Escape(want) + @"_C[A-Z]?\.uasset$", System.Text.RegularExpressions.RegexOptions.IgnoreCase));
                        if (f != null) tn = SaveTexture(provider.LoadPackage(f).GetExports().OfType<UTexture2D>().First(), outDir, texDone, opts, 2048);
                    }
                    mats.Add(tn);
                    normals.Add(mat is null ? null : ExportNormal(mat, outDir, texDone, opts));
                    lidar.Add(mat is null ? null : ExportNamedTexture(mat, "Mesh Lidar Color", outDir, texDone, opts, 2048));
                    matNames.Add(mat is null ? null : RootName(mat));
                    if (tn is null) misses.Add(mat is null ? "(none)" : $"{mat.Name}: {ParamNames(mat)}");
                }
                var b = cm.Bounds;
                File.WriteAllText(meta, JsonConvert.SerializeObject(new
                {
                    path,
                    bounds = new { min = new[] { b.Min.X, b.Min.Y, b.Min.Z }, max = new[] { b.Max.X, b.Max.Y, b.Max.Z } },
                    sections = lod.Sections.Select((s, i) => new { first = s.FirstIndex, count = s.NumFaces * 3, mat = i }),
                    materials = mats,
                    normals,
                    lidar,
                    matNames,
                    misses,
                }));
                ok++;
            }
            catch (Exception e)
            {
                bad++;
                Console.Error.WriteLine($"{path}: {e.Message}");
                File.WriteAllText(meta, JsonConvert.SerializeObject(new { path, error = e.Message }));
            }
        }
        Console.Error.WriteLine($"meshes: {ok} exported, {skip} cached, {bad} failed");
    }

    // instance name + base material name, e.g. "MI_Glass_01|M_BrokenGlassSDF" (lets the renderer hide decals, tint glass)
    static string RootName(UMaterialInterface m)
    {
        var root = m;
        for (var cur = m; cur != null; cur = SafeParent(cur)) root = cur;
        return root == m ? m.Name : $"{m.Name}|{root.Name}";
    }

    static string ParamNames(UMaterialInterface m)
    {
        var names = new List<string>();
        for (var cur = m; cur != null && names.Count < 40; cur = SafeParent(cur))
        {
            if (cur is UMaterialInstanceConstant mic) names.AddRange(mic.TextureParameterValues.Select(p => p.ParameterInfo.Name.Text));
            else names.Add($"[{cur.GetType().Name} {cur.Name}]");
        }
        return string.Join(",", names.Distinct());
    }

    // Embark packs normals as XY in RG (NOH = normal+occlusion+height, NR = +roughness, NXX/NMX); DirectX green.
    // Exported as a plain RGB OpenGL-convention normal map: <name>_n.webp (≤ 512 px).
    static readonly System.Text.RegularExpressions.Regex NormalParam = new(@"^(0\.\s*NOH|Normal|NormalMap|Normal Map|NOH|NR|Normal Base|NXX/NMX Texture|1\.\s*Material NOH|Base_Material_NOH|Layer01_Normal)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

    internal static string? ExportNormal(UMaterialInterface mat, string outDir, HashSet<string> done, ExportOptions opts)
    {
        UTexture? tex = null;
        for (var cur = mat; cur != null && tex == null; cur = SafeParent(cur))
        {
            if (cur is not UMaterialInstanceConstant mic) continue;
            var pick = mic.TextureParameterValues.FirstOrDefault(p => NormalParam.IsMatch(p.ParameterInfo.Name.Text));
            try { tex = pick?.ParameterValue.Load<UTexture>(); } catch { }
        }
        if (tex is not UTexture2D t2) return null;
        var name = t2.Name + "_n";
        var dst = Path.Combine(outDir, "t", name + ".webp");
        if (done.Add(name) && !File.Exists(dst))
        {
            try
            {
                var img = t2.Decode(opts);
                if (img == null) return null;
                using var bmp = Tex.Decode(img.Encode(opts, out _));
                var scale = Math.Min(1.0, 512.0 / Math.Max(bmp.Width, bmp.Height));
                using var small = Tex.Shrink(bmp, (int)(bmp.Width * scale), (int)(bmp.Height * scale));
                using var outBmp = Tex.NormalMap(small);
                using var webp = outBmp.Encode(SKEncodedImageFormat.Webp, 90);
                File.WriteAllBytes(dst, webp.ToArray());
            }
            catch (Exception e) { Console.Error.WriteLine($"normal {t2.Name}: {e.Message}"); return null; }
        }
        return name;
    }

    // a texture parameter by exact name, walking up the instance parents (e.g. "Mesh Lidar Color": world colour map
    // that nature materials project top-down by world XY)
    internal static string? ExportNamedTexture(UMaterialInterface mat, string param, string outDir, HashSet<string> done, ExportOptions opts, int maxSize)
    {
        for (var cur = mat; cur != null; cur = SafeParent(cur))
        {
            if (cur is not UMaterialInstanceConstant mic) continue;
            var p = mic.TextureParameterValues.FirstOrDefault(x => x.ParameterInfo.Name.Text == param);
            if (p == null) continue;
            UTexture2D? t = null;
            try { t = p.ParameterValue.Load<UTexture2D>(); } catch { }
            if (t == null) return null;
            if (done.Add(t.Name) && !File.Exists(Path.Combine(outDir, "t", t.Name + ".webp")))
            {
                var img = t.Decode(opts);
                if (img == null) return null;
                using var bmp = Tex.Decode(img.Encode(opts, out _));
                var scale = Math.Min(1.0, (double)maxSize / Math.Max(bmp.Width, bmp.Height));
                using var small = scale < 1 ? Tex.Shrink(bmp, (int)(bmp.Width * scale), (int)(bmp.Height * scale)) : bmp.Copy();
                using var webp = small.Encode(SKEncodedImageFormat.Webp, 88);
                File.WriteAllBytes(Path.Combine(outDir, "t", t.Name + ".webp"), webp.ToArray());
            }
            return t.Name;
        }
        return null;
    }

    static UMaterialInterface? SafeParent(UMaterialInterface m)
    {
        try { return (m as UMaterialInstance)?.Parent?.Load<UMaterialInterface>(); } catch { return null; }
    }

    // rank of a directly referenced texture as base colour: _CR/_C/_CS/_CA/_CH/_BC first, masks and normals never
    static int BaseRef(string n) =>
        System.Text.RegularExpressions.Regex.IsMatch(n, @"_(N|NOH|NOM|NR|NXX|NAO|NAOH|M|MASK|H|HX|AO|ORM|E|EM|Noise|X|XXT|NRH|NX|NN|NCA|NXA)(_|$)|^Default|Noise|BlendFunc|Gradient|Lightbulb|ColoVar|Color_Var|Leaks", System.Text.RegularExpressions.RegexOptions.IgnoreCase) ? 9 :
        System.Text.RegularExpressions.Regex.IsMatch(n, @"_(CR|C|CS|CA|CH|BC|D|Diffuse|BaseColor)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase) ? 0 :
        n.Contains("Grunge", StringComparison.OrdinalIgnoreCase) || n.Contains("Detail", StringComparison.OrdinalIgnoreCase) ? 9 : 5;

    // first texture parameter that looks like base colour, walking up the material-instance parents
    internal static string? ExportBaseColor(UMaterialInterface mat, string outDir, HashSet<string> done, ExportOptions opts, int maxSize = 512)
    {
        UTexture? tex = null;
        for (var cur = mat; cur != null && tex == null; cur = SafeParent(cur))
        {
            if (cur is UMaterialInstanceConstant mic)
            {
                var ps = mic.TextureParameterValues;
                // Embark naming: "CR" = colour + roughness; prefer base material over overlay/wear/breakup layers
                var pick = ps.FirstOrDefault(p => ColorParams.Any(n => p.ParameterInfo.Name.Text.Equals(n, StringComparison.OrdinalIgnoreCase)))
                    ?? ps.FirstOrDefault(p => BaseCr.IsMatch(p.ParameterInfo.Name.Text))
                    ?? ps.FirstOrDefault(p => AnyCr.IsMatch(p.ParameterInfo.Name.Text) && !Layer.IsMatch(p.ParameterInfo.Name.Text))
                    ?? ps.FirstOrDefault(p => p.ParameterInfo.Name.Text.Contains("BaseColor", StringComparison.OrdinalIgnoreCase)
                        || p.ParameterInfo.Name.Text.Contains("Diffuse", StringComparison.OrdinalIgnoreCase)
                        || p.ParameterInfo.Name.Text.Contains("Atlas", StringComparison.OrdinalIgnoreCase))
                    ?? ps.FirstOrDefault(p => p.ParameterInfo.Name.Text is "Color Top" or "CR_1");  // debris piles, paving
                try { tex = pick?.ParameterValue.Load<UTexture>(); } catch { }
            }
            // no colour parameter anywhere: the base material samples its texture directly (M_Road_Dirt_02_B:
            // T_Road_Dirt_02_B_CR). Take the colour-looking one among the textures it references
            // Only simple opaque materials: exactly one colour-suffixed texture (decals, glass, lights and FX take
            // noise / gradient / atlas textures that are no base colour)
            else if (cur is UMaterial um && um.ReferencedTextures is { Count: > 0 } refs
                     && !System.Text.RegularExpressions.Regex.IsMatch(um.Name, @"Decal|Mural|Glass|Glow|Light|Emissive|Water|FX|Fresnel|SDF|Sticker|Ocean|Cobweb|Blinds|Win_|^M_Cables_01$", System.Text.RegularExpressions.RegexOptions.IgnoreCase))
            {
                var cols = refs.Where(r => r != null && !r.IsNull && BaseRef(r.Name) == 0).Select(r => r.Name).Distinct().ToList();
                if (cols.Count == 1)
                    try { tex = refs.First(r => r != null && !r.IsNull && r.Name == cols[0]).Load<UTexture>(); } catch { }
                break;
            }
        }
        return tex is UTexture2D t2 ? SaveTexture(t2, outDir, done, opts, maxSize) : null;
    }

    static string? SaveTexture(UTexture2D t2, string outDir, HashSet<string> done, ExportOptions opts, int maxSize)
    {
        var name2 = t2.Name;
        if (done.Add(name2))
        {
            var dst = Path.Combine(outDir, "t", name2 + ".webp");
            if (!File.Exists(dst) || maxSize > 512)
            {
                try
                {
                    var img = t2.Decode(opts);
                    if (img != null)
                    {
                        using var bmp = Tex.Decode(img.Encode(opts, out _));
                        var scale = Math.Min(1.0, (double)maxSize / Math.Max(bmp.Width, bmp.Height));
                        using var small = scale < 1 ? Tex.Shrink(bmp, (int)(bmp.Width * scale), (int)(bmp.Height * scale)) : bmp.Copy();
                        using var webp = small.Encode(SKEncodedImageFormat.Webp, 80);
                        File.WriteAllBytes(dst, webp.ToArray());
                    }
                }
                catch (Exception e) { Console.Error.WriteLine($"tex {name2}: {e.Message}"); return null; }
            }
        }
        return name2;
    }
}

// Landscape: one mesh per streaming proxy via CUE4Parse's landscape converter.
// <out>/l/<hash(pkg|proxy)>.bin = same layout as static meshes (positions in the proxy's local space, see .json bounds)
static class LandscapeExport
{
    // landscape layer → tiling ground texture. The layer graph lives in the landscape material; this maps the
    // layer names used on the maps to the textures that material references (first existing candidate wins).
    static readonly (string Layer, string[] Textures)[] LayerTextures =
    {
        // by name: the layer functions keep no texture references in the cook, only the map's landscape material does
        // Riven Tides
        ("Beach_Grass", new[] { "T_GrassBeach_01_CH" }),
        ("Beach_01", new[] { "T_BeachSand_01_CH" }),
        ("Ocean_Floor", new[] { "T_OceanFloor_01_CH" }),
        ("South_Sand_01_LayerInfo_1", new[] { "T_SandCoastal_01_CH" }),
        ("South_Fine_LayerInfo_2", new[] { "T_SoilTwigs_01_CH" }),
        ("South_Dirt_LayerInfo_2", new[] { "T_SoilSand_01_CH" }),
        ("South_Dunes_LayerInfo_2", new[] { "T_South_Base_Sand_Dunes_05_CR" }),
        // Frozen Trail (Snow_01 and 02 have no texture: plain snow in the renderer; 03 is dark on the map)
        ("Snow_03", new[] { "T_FZT_SnowForestMelted_01_CH" }),
        ("Dirt_01_LayerInfo_1", new[] { "T_FZT_FrozenDirt_01_CH" }),
        ("Grass_01_LayerInfo", new[] { "T_FZT_FrozenGrass_01_CH" }),
        // Blue Gate
        ("BaseMeadow", new[] { "T_TBG_GrassWild_01_CH" }),
        ("ForestLeaves", new[] { "T_TBG_GroundLeaves_01_CH" }),
        ("ForestTwigs", new[] { "T_TBG_ForestTwigs_01_CH" }),
        ("GravelSoil", new[] { "T_TBG_GravelSoil_01_CH" }),
        ("GravelRough", new[] { "T_TBG_RockRough_01_CH" }),
        ("GravelFine", new[] { "T_TBG_RiverPebbles_01_CH" }),
        // Buried City, Spaceport
        ("VolcanicBlack_Coarse", new[] { "T_South_VolcanicBlack_Coarse_01_CH" }),
        ("South_Sand_02", new[] { "T_South_Base_Ground_Sand_02_CH" }),
        ("South_Sand_01", new[] { "T_South_Base_Sand_Dunes_04_CH" }),
        ("VolcanicRed_Coarse", new[] { "T_South_VolcanicRed_Coarse_01_CH", "T_South_VolcanicRed_Coarse_02_CH" }),
        ("VolcanicRed_Fine", new[] { "T_South_VolcanicRed_Fine_02_CH" }),
        ("Dirt_Gravel", new[] { "T_South_Base_Rock_Gravel_01_CH", "T_South_Base_Ground_Gravel_01_CH" }),
        ("Sulfur", new[] { "T_South_Sulfur_Ground_Dirt_01_C" }),
        ("Dunes", new[] { "T_South_Base_Sand_Dunes_04_CH" }),
        ("Forest_Needle", new[] { "T_South_Forest_GroundSoil_01_CH" }),
        ("Forest_Bark", new[] { "T_South_Forest_GroundSoil_01_CH" }),
        ("Forest_Rocks", new[] { "T_South_Forest_PineRocks_01_CH" }),
        ("South_Coarse", new[] { "T_South_Base_Ground_Gravel_01_CH" }),
        ("South_Dirt", new[] { "T_South_Base_Ground_Dirt_02_CH" }),
        ("South_Fine", new[] { "T_South_Base_Ground_Dirt_01_CH" }),
        ("North", new[] { "T_North_Base_Dirt_01_CR" }),
    };
    static readonly Dictionary<string, string?> TexPaths = new(StringComparer.OrdinalIgnoreCase);

    static string? LayerTexture(CUE4Parse.FileProvider.IFileProvider provider, string layer, string outDir, HashSet<string> done, ExportOptions opts)
    {
        if (layer.Contains("Visibility")) return null; // holes; grass layers without an entry above: tinted in the renderer
        foreach (var (key, cands) in LayerTextures)
        {
            if (!layer.Contains(key, StringComparison.OrdinalIgnoreCase) || layer.Contains("Grass") && !key.Contains("Grass")) continue;
            foreach (var c in cands)
            {
                if (!TexPaths.TryGetValue(c, out var path))
                    TexPaths[c] = path = provider.Files.Keys.FirstOrDefault(k => k.EndsWith("/" + c + ".uasset", StringComparison.OrdinalIgnoreCase));
                if (path == null) continue;
                if (done.Add(c) && !File.Exists(Path.Combine(outDir, "t", c + ".webp")))
                {
                    var t = provider.LoadPackage(path).GetExports().OfType<CUE4Parse.UE4.Assets.Exports.Texture.UTexture2D>().First();
                    var img = t.Decode(opts)!;
                    using var bmp = Tex.Decode(img.Encode(opts, out _));
                    var scale = Math.Min(1.0, 1024.0 / Math.Max(bmp.Width, bmp.Height));
                    using var small = Tex.Shrink(bmp, (int)(bmp.Width * scale), (int)(bmp.Height * scale));
                    // _CH / _CR keep height or roughness in alpha: drop it so the renderer reads plain colour
                    using var opaque = new SkiaSharp.SKBitmap(small.Width, small.Height, SkiaSharp.SKColorType.Rgba8888, SkiaSharp.SKAlphaType.Opaque);
                    using (var cv = new SkiaSharp.SKCanvas(opaque)) { cv.Clear(SkiaSharp.SKColors.Black); cv.DrawBitmap(small, 0, 0, new SkiaSharp.SKPaint { BlendMode = SkiaSharp.SKBlendMode.Src }); }
                    for (int y = 0; y < opaque.Height; y++) for (int x = 0; x < opaque.Width; x++) { var px = opaque.GetPixel(x, y); opaque.SetPixel(x, y, px.WithAlpha(255)); }
                    using var webp = opaque.Encode(SkiaSharp.SKEncodedImageFormat.Webp, 85);
                    File.WriteAllBytes(Path.Combine(outDir, "t", c + ".webp"), webp.ToArray());
                }
                return c;
            }
        }
        return null;
    }

    // Some components are cooked with an empty WeightmapLayerAllocations (the town of 114): the converter sees no ground
    // there. Their material instance still names the weight textures (Weightmap0..n) and each layer's channel;
    // MobileWeightmapLayerAllocations says which texture. Checked byte for byte against the converter (LAND_MATW=all). Skipped when the instance has the same texture in two slots:
    // the cook dropped the ground weights there (components with a visibility allocation only).
    static void AddMaterialWeights(CUE4Parse.UE4.Assets.Exports.Component.Landscape.ULandscapeComponent c,
        CUE4Parse.UE4.Assets.Exports.Component.Landscape.ULandscapeComponent[] comps, Dictionary<string, SKBitmap> maps, int n0, ExportOptions opts)
    {
        static List<(string Layer, int Tex, int Ch)> Alloc(CUE4Parse.UE4.Assets.Exports.UObject o, string prop)
        {
            var r = new List<(string, int, int)>();
            foreach (var a in o.GetOrDefault<CUE4Parse.UE4.Assets.Objects.FStructFallback[]>(prop, Array.Empty<CUE4Parse.UE4.Assets.Objects.FStructFallback>()))
                r.Add((a.GetOrDefault<CUE4Parse.UE4.Objects.UObject.FPackageIndex>("LayerInfo")?.Name ?? "", a.GetOrDefault<byte>("WeightmapTextureIndex"), a.GetOrDefault<byte>("WeightmapTextureChannel")));
            return r;
        }
        if (Environment.GetEnvironmentVariable("LAND_MATW") != "all"  // all: check the method against the converter
            && c.GetWeightmapLayerAllocations().Any(a => !(a.LayerInfo?.Name ?? "").Contains("Visibility"))) return;
        var mi = c.GetOrDefault<CUE4Parse.UE4.Objects.UObject.FPackageIndex[]>("MaterialInstances", Array.Empty<CUE4Parse.UE4.Objects.UObject.FPackageIndex>())
            .FirstOrDefault()?.Load<UMaterialInstanceConstant>();
        if (mi == null) return;
        var tex = mi.TextureParameterValues.Where(p => p.ParameterInfo.Name.Text.StartsWith("Weightmap"))
            .ToDictionary(p => int.Parse(p.ParameterInfo.Name.Text["Weightmap".Length..]), p => p.ParameterValue);
        if (tex.Values.Select(t => t.Name).Distinct().Count() != tex.Count)
        {
            Console.Error.WriteLine($"landscape: {c.Name} ({c.SectionBaseX},{c.SectionBaseY}): ground weights not in the cook");
            return;
        }
        int bx = comps.Min(x => x.SectionBaseX), by = comps.Min(x => x.SectionBaseY), sub = c.SubsectionSizeQuads, q = c.ComponentSizeQuads;
        var bmps = new Dictionary<int, SKBitmap>();
        foreach (var (i, t) in tex)
            if (t.Load<UTexture2D>()?.Decode(opts) is { } img)
            {   // unpremultiplied: alpha is a layer too, the default decode zeroes RGB wherever that layer is 0
                using var codec = SKCodec.Create(new MemoryStream(img.Encode(opts, out _)));
                bmps[i] = SKBitmap.Decode(codec, new SKImageInfo(codec.Info.Width, codec.Info.Height, SKColorType.Bgra8888, SKAlphaType.Unpremul));
            }
        var added = new List<string>();
        // the mobile list repacks the channels (layers without weight are dropped); the real channel is the material's
        // LayerMask_<layer>
        var mask = mi.VectorParameterValues.Where(p => p.ParameterInfo.Name.Text.StartsWith("LayerMask_") && p.ParameterValue != null)
            .ToDictionary(p => p.ParameterInfo.Name.Text["LayerMask_".Length..], p => p.ParameterValue!.Value);
        foreach (var (layer, ti, mch) in Alloc(c, "MobileWeightmapLayerAllocations"))
        {
            var ch = !mask.TryGetValue(layer.Replace("_LayerInfo", ""), out var m) ? mch : m.R > 0.5f ? 0 : m.G > 0.5f ? 1 : m.B > 0.5f ? 2 : 3;
            if (layer.Length == 0 || layer.Contains("Visibility") || !bmps.TryGetValue(ti, out var src)) continue;
            if (!maps.TryGetValue(layer, out var dst)) { maps[layer] = dst = new SKBitmap(n0, n0); dst.Erase(SKColors.Black); }
            double sum = 0;
            for (int y = 0; y <= q; y++)
                for (int x = 0; x <= q; x++)
                {
                    // each subsection stores its own border vertex: texel = quad + subsection number
                    var px = src.GetPixel(x + Math.Min((x - (x == q ? 1 : 0)) / sub, c.NumSubsections - 1), y + Math.Min((y - (y == q ? 1 : 0)) / sub, c.NumSubsections - 1));
                    var v = ch switch { 0 => px.Red, 1 => px.Green, 2 => px.Blue, _ => px.Alpha };
                    sum += v;
                    dst.SetPixel(c.SectionBaseX - bx + x, c.SectionBaseY - by + y, new SKColor(v, v, v));
                }
            added.Add($"{layer.Replace("_LayerInfo", "")} {sum / (q + 1) / (q + 1):0}");
        }
        Console.Error.WriteLine($"landscape: {c.Name} ({c.SectionBaseX},{c.SectionBaseY}): weights from the material: {string.Join(", ", added)}");
    }

    public static void Run(CUE4Parse.FileProvider.IFileProvider provider, string listFile, string outDir)
    {
        Directory.CreateDirectory(Path.Combine(outDir, "l"));
        Directory.CreateDirectory(Path.Combine(outDir, "t"));
        var opts = new ExportOptions();
        var texDone = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        int ok = 0, bad = 0;
        foreach (var line in File.ReadAllLines(listFile).Where(l => l.Contains('|')).Distinct())
        {
            var (pkg, name) = (line.Split('|')[0], line.Split('|')[1].Trim());
            var h = MeshExport.Hash(pkg + "|" + name);
            var dst = Path.Combine(outDir, "l", h + ".bin");
            if (File.Exists(dst) && File.ReadAllText(Path.ChangeExtension(dst, ".json")).Contains("\"layers\"")) continue;
            try
            {
                var proxy = provider.LoadPackage(pkg + ".umap").GetExports().OfType<CUE4Parse.UE4.Assets.Exports.Actor.ALandscapeProxy>().First(e => e.Name == name);
                var comps = proxy.LandscapeComponents.Select(c => c.Load<CUE4Parse.UE4.Assets.Exports.Component.Landscape.ULandscapeComponent>()!).Where(c => c != null).ToArray();
                if (!CUE4Parse_Conversion.Meshes.MeshConverter.TryConvert(proxy, comps, ELandscapeFlags.Mesh | ELandscapeFlags.Weightmap, out var dto, out var hmaps, out var wmaps) || dto.LODs.Count == 0)
                    throw new Exception("convert failed");
                var lod = dto.LODs[0];
                // per-vertex layer weights: <hash>.w.bin = [u32 n][u32 layers][u8 weight * n * n per layer]
                var layers = new List<object>();
                using (var ww = new BinaryWriter(File.Create(Path.ChangeExtension(dst, ".w.bin"))))
                {
                    var maps = wmaps.Where(kv => kv.Value is SkiaSharp.SKBitmap && !kv.Key.StartsWith("NormalMap"))
                        .ToDictionary(kv => kv.Key, kv => (SkiaSharp.SKBitmap)(object)kv.Value!);
                    var n0 = maps.Count > 0 ? maps.Values.First().Width : 0;
                    if (n0 == 0) n0 = comps.Max(c => c.SectionBaseX) - comps.Min(c => c.SectionBaseX) + comps[0].ComponentSizeQuads + 1;
                    foreach (var c in comps) AddMaterialWeights(c, comps, maps, n0, opts);
                    ww.Write((uint)n0);
                    ww.Write((uint)maps.Count);
                    foreach (var (layer, img) in maps)
                    {
                        var bmp = img;
                        for (int y = 0; y < n0; y++)
                            for (int x = 0; x < n0; x++) ww.Write(bmp.GetPixel(x, y).Red);
                        var tex = LayerTexture(provider, layer, outDir, texDone, opts);
                        layers.Add(new { name = layer, texture = tex });
                    }
                }
                using (var bw = new BinaryWriter(File.Create(dst)))
                {
                    bw.Write((uint)lod.Vertices.Length);
                    bw.Write((uint)lod.Indices.Length);
                    foreach (var v in lod.Vertices) { bw.Write(v.Position.X); bw.Write(v.Position.Y); bw.Write(v.Position.Z); }
                    foreach (var v in lod.Vertices) { bw.Write(v.Normal.X); bw.Write(v.Normal.Y); bw.Write(v.Normal.Z); }
                    foreach (var v in lod.Vertices) { bw.Write(v.Uv.U); bw.Write(v.Uv.V); }
                    foreach (var i in lod.Indices) bw.Write((uint)i);
                }
                var b = dto.Bounds;
                // baked colour map of the landscape tile (OverrideMaterial → "Color" texture, e.g. T_TheDam_01_Color_x4_y6)
                string? color = null;
                try
                {
                    var mat = comps.Select(c => c.GetOrDefault<CUE4Parse.UE4.Objects.UObject.FPackageIndex>("OverrideMaterial"))
                        .FirstOrDefault(i => i != null && !i.IsNull)?.Load<UMaterialInterface>();
                    if (mat != null) color = MeshExport.ExportBaseColor(mat, outDir, texDone, opts, 2048);
                }
                catch (Exception e) { Console.Error.WriteLine($"{name}: colour {e.Message}"); }
                var sbase = proxy.GetOrDefault<CUE4Parse.UE4.Objects.Core.Math.FIntPoint>("SectionBase");
                File.WriteAllText(Path.ChangeExtension(dst, ".json"), JsonConvert.SerializeObject(new
                {
                    pkg, name, bounds = new { min = new[] { b.Min.X, b.Min.Y, b.Min.Z }, max = new[] { b.Max.X, b.Max.Y, b.Max.Z } },
                    sectionBase = new[] { sbase.X, sbase.Y }, color, layers,
                }));
                ok++;
            }
            catch (Exception e) { bad++; Console.Error.WriteLine($"{pkg}|{name}: {e.Message}"); }
        }
        Console.Error.WriteLine($"landscape: {ok} exported, {bad} failed");
    }
}

// Material parameters the renderer needs beyond the base colour, for decal and emissive-mask materials:
// <out>/m/<hash(mesh)>.params.json = {path, sections: [null | {name, textures: {param: texture}, scalars: {param: v},
// vectors: {param: [r,g,b,a]}, switches: {param: bool}, blend, clip}]}, walking the instance chain (the nearest
// instance wins). Textures (with alpha) go to <out>/t/<name>.webp. Run on meshes whose materials match the filter.
static class MatParamsExport
{
    static readonly System.Text.RegularExpressions.Regex Want = new(Environment.GetEnvironmentVariable("MATPARAMS_WANT") ?? @"Decal|Mural|Sticker|XEM|M_PropPreset|TreeTrunk|M_Tarmac", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

    public static void Run(IFileProvider provider, string listFile, string outDir)
    {
        var opts = new ExportOptions();
        var texDone = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        int ok = 0, bad = 0;
        foreach (var path in File.ReadAllLines(listFile).Select(l => l.Trim()).Where(l => l.Length > 0))
        {
            var h = MeshExport.Hash(path);
            try
            {
                var sm = provider.LoadPackageObject<UStaticMesh>(path + "." + path.Split('/')[^1]);
                if (!sm.TryConvert(out StaticMeshDto cm, EMeshQuality.Highest) || cm.LODs.Count == 0) throw new Exception("no LOD");
                var secs = new List<object?>();
                foreach (var sec in cm.LODs[0].Sections)
                {
                    var mi = sec.MaterialIndex >= 0 && sec.MaterialIndex < cm.Materials.Length ? cm.Materials[sec.MaterialIndex].Material : null;
                    UMaterialInterface? mat = null;
                    try { mat = mi?.Load<UMaterialInterface>(); } catch { }
                    secs.Add(mat is null ? null : Params(mat, outDir, texDone, opts));
                }
                File.WriteAllText(Path.Combine(outDir, "m", h + ".params.json"), JsonConvert.SerializeObject(new { path, sections = secs }));
                ok++;
            }
            catch (Exception e) { bad++; Console.Error.WriteLine($"{path}: {e.Message}"); }
        }
        Console.Error.WriteLine($"matparams: {ok} meshes, {bad} failed");
    }

    static object? Params(UMaterialInterface mat, string outDir, HashSet<string> done, ExportOptions opts)
    {
        var chain = new List<UMaterialInterface>();
        for (var cur = mat; cur != null && chain.Count < 12; cur = Parent(cur)) chain.Add(cur);
        if (!chain.Any(m => Want.IsMatch(m.Name))) return null;
        var textures = new Dictionary<string, string?>();
        var scalars = new Dictionary<string, float>();
        var vectors = new Dictionary<string, float[]>();
        var switches = new Dictionary<string, bool>();
        string? blend = null;
        float? clip = null;
        foreach (var m in chain)
        {
            if (m is not UMaterialInstanceConstant mic) continue;
            foreach (var p in mic.ScalarParameterValues) scalars.TryAdd(p.ParameterInfo.Name.Text, p.ParameterValue);
            foreach (var p in mic.VectorParameterValues)
                if (p.ParameterValue is { } c) vectors.TryAdd(p.ParameterInfo.Name.Text, new[] { c.R, c.G, c.B, c.A });
            foreach (var p in mic.TextureParameterValues)
            {
                var n = p.ParameterInfo.Name.Text;
                if (textures.ContainsKey(n)) continue;
                UTexture2D? t = null;
                try { t = p.ParameterValue.Load<UTexture2D>(); } catch { }
                textures[n] = t is null ? null : Save(t, outDir, done, opts);
            }
            var sp = mic.StaticParameters;
            if (sp != null)
                foreach (var s in sp.StaticSwitchParameters) switches.TryAdd(s.ParameterInfo.Name.Text, s.Value);
            var bo = mic.BasePropertyOverrides;
            if (bo != null)
            {
                if (blend == null && bo.bOverride_BlendMode) blend = bo.BlendMode.ToString();
                if (clip == null && bo.bOverride_OpacityMaskClipValue) clip = bo.OpacityMaskClipValue;
            }
        }
        var root = chain[^1];
        return new { name = $"{mat.Name}|{root.Name}", textures, scalars, vectors, switches, blend, clip };
    }

    static string? Save(UTexture2D t, string outDir, HashSet<string> done, ExportOptions opts)
    {
        var dst = Path.Combine(outDir, "t", t.Name + ".webp");
        if (done.Add(t.Name) && !File.Exists(dst))
        {
            try
            {
                var img = t.Decode(opts);
                if (img == null) return null;
                using var bmp = Tex.Decode(img.Encode(opts, out _));
                var scale = Math.Min(1.0, 1024.0 / Math.Max(bmp.Width, bmp.Height));
                using var small = scale < 1 ? Tex.Shrink(bmp, (int)(bmp.Width * scale), (int)(bmp.Height * scale)) : bmp.Copy();
                using var webp = small.Encode(SKEncodedImageFormat.Webp, 88);
                File.WriteAllBytes(dst, webp.ToArray());
            }
            catch (Exception e) { Console.Error.WriteLine($"tex {t.Name}: {e.Message}"); return null; }
        }
        return t.Name;
    }

    static UMaterialInterface? Parent(UMaterialInterface m)
    {
        try { return (m as UMaterialInstance)?.Parent?.Load<UMaterialInterface>(); } catch { return null; }
    }
}

// A texture array (e.g. TA_South_Base_Detail_01, the rock detail set) → one WebP per slice: <out>/t/<name>_<i>.webp
static class TexArrayExport
{
    public static void Run(IFileProvider provider, string path, string outDir)
    {
        var opts = new ExportOptions();
        var ta = provider.LoadPackageObject<UTexture2DArray>(path + "." + path.Split('/')[^1]);
        var imgs = ta.DecodeTextureArray(opts);
        Console.Error.WriteLine($"{ta.Name}: {imgs?.Length} slices");
        for (int i = 0; imgs != null && i < imgs.Length; i++)
        {
            if (imgs[i] == null) continue;
            using var bmp = Tex.Decode(imgs[i].Encode(opts, out _));
            using var webp = bmp.Encode(SKEncodedImageFormat.Webp, 92);
            File.WriteAllBytes(Path.Combine(outDir, "t", $"{ta.Name}_{i}.webp"), webp.ToArray());
            Console.Error.WriteLine($"  {i}: {bmp.Width}x{bmp.Height}");
        }
    }
}
