using CUE4Parse.UE4.Assets.Exports.Component;
using CUE4Parse.UE4.Assets.Exports.Component.StaticMesh;
using CUE4Parse.UE4.Objects.Core.Math;
using CUE4Parse.UE4.Objects.UObject;

/// Położenie komponentów poziomu i blueprintu.
static class Placement
{
    /// Położenie komponentu w poziomie. Biblioteka pomija gniazda (AttachSocketName), a wisi na nich np. 12 celów kombajnu.
    public static FTransform InLevel(USceneComponent component)
    {
        var at = component.GetRelativeTransform();
        if (component.GetOrDefault<FPackageIndex>("AttachParent")?.Load() is not USceneComponent parent) return at;
        return at * Socket(parent, component.GetOrDefault<FName>("AttachSocketName").Text) * InLevel(parent);
    }

    /// Gniazdo bryły, na której coś wisi, względem tej bryły.
    public static FTransform Socket(USceneComponent on, string name)
    {
        if (name is "None" or "") return FTransform.Identity;
        if (on is not UStaticMeshComponent component || component.GetLoadedStaticMesh() is not { } mesh) return FTransform.Identity;
        foreach (var reference in mesh.GetOrDefault<FPackageIndex[]>("Sockets") ?? [])
        {
            if (reference.Load() is not { } socket || socket.GetOrDefault<FName>("SocketName").Text != name) continue;
            return new FTransform(
                socket.GetOrDefault("RelativeRotation", new FRotator()),
                socket.GetOrDefault("RelativeLocation", FVector.ZeroVector),
                socket.GetOrDefault("RelativeScale", FVector.OneVector));
        }
        Console.Error.WriteLine($"  {mesh.Name}: no socket {name}");
        return FTransform.Identity;
    }

    /// Wszystkie sztuki bryły: jedna albo tyle, ile ma instancji.
    public static IEnumerable<FTransform> Instances(UStaticMeshComponent component, FTransform at)
    {
        if (component is UInstancedStaticMeshComponent many && many.GetInstances() is { Length: > 0 } instances)
            return instances.Select(i => i.TransformData * at);
        return [at];
    }

    public static float[] Matrix(FTransform transform)
    {
        var m = transform.ToMatrixWithScale();
        return
        [
            m.M00, m.M01, m.M02, m.M03,
            m.M10, m.M11, m.M12, m.M13,
            m.M20, m.M21, m.M22, m.M23,
            m.M30, m.M31, m.M32, m.M33,
        ];
    }
}
