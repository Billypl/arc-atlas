using CUE4Parse.UE4.Objects.Core.Math;
using CUE4Parse_Conversion.Dto;

/// Vertices and triangles as binary files.
static class Geometry
{
    /// [u32 vertices][u32 indices][f32 position*3][f32 normal*3][f32 uv*2][u32 index]
    public static void Save<T>(string path, T[] vertices, uint[] indices) where T : IMeshVertex
    {
        using var file = new BinaryWriter(File.Create(path));
        file.Write((uint)vertices.Length);
        file.Write((uint)indices.Length);
        WritePositions(file, vertices);
        foreach (var vertex in vertices)
        {
            file.Write(vertex.Normal.X);
            file.Write(vertex.Normal.Y);
            file.Write(vertex.Normal.Z);
        }
        foreach (var vertex in vertices)
        {
            file.Write(vertex.Uv.U);
            file.Write(vertex.Uv.V);
        }
        WriteIndices(file, indices);
    }

    public static void WritePositions<T>(BinaryWriter file, T[] vertices) where T : IMeshVertex
    {
        foreach (var vertex in vertices)
        {
            file.Write(vertex.Position.X);
            file.Write(vertex.Position.Y);
            file.Write(vertex.Position.Z);
        }
    }

    public static void WriteIndices(BinaryWriter file, uint[] indices)
    {
        foreach (var index in indices) file.Write(index);
    }

    /// {min, max} for a .json file.
    public static object Bounds(FBox box) =>
        new { min = new[] { box.Min.X, box.Min.Y, box.Min.Z }, max = new[] { box.Max.X, box.Max.Y, box.Max.Z } };

    /// Which triangles have which material slot, for the .json files of the site's 3D models.
    public static object Sections(MeshSectionDto[] sections, MeshMaterialDto[] materials) =>
        sections.Select(s => new
        {
            first = s.FirstIndex,
            faces = s.NumFaces,
            mat = s.MaterialIndex < materials.Length ? materials[s.MaterialIndex].SlotName : "",
        }).ToList();
}
