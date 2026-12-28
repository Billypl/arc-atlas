using CUE4Parse.UE4.Assets.Exports;
using CUE4Parse.UE4.Assets.Exports.Material;
using CUE4Parse.UE4.Objects.UObject;

/// A material instance, the instances it is made from and the base material at the end.
static class MaterialChain
{
    /// Null when the object is missing or the library cannot read it.
    public static T? TryLoad<T>(FPackageIndex? reference) where T : UObject
    {
        try
        {
            return reference?.Load<T>();
        }
        catch
        {
            return null;
        }
    }

    public static IEnumerable<UMaterialInterface> Of(UMaterialInterface material)
    {
        for (var current = material; current != null; current = Parent(current)) yield return current;
    }

    static UMaterialInterface? Parent(UMaterialInterface material)
    {
        try
        {
            return (material as UMaterialInstance)?.Parent?.Load<UMaterialInterface>();
        }
        catch
        {
            return null;
        }
    }

    /// Instance name + base material name, e.g. "MI_Glass_01|M_BrokenGlassSDF" (lets the renderer hide decals, tint glass).
    public static string RootName(UMaterialInterface material)
    {
        var root = Of(material).Last();
        return root == material ? material.Name : $"{material.Name}|{root.Name}";
    }

    /// The texture parameters there are, for the list of materials without a base colour.
    public static string ParameterNames(UMaterialInterface material)
    {
        var names = new List<string>();
        foreach (var link in Of(material))
        {
            if (names.Count >= 40) break;
            if (link is UMaterialInstanceConstant instance)
                names.AddRange(instance.TextureParameterValues.Select(p => p.ParameterInfo.Name.Text));
            else
                names.Add($"[{link.GetType().Name} {link.Name}]");
        }
        return string.Join(",", names.Distinct());
    }
}
