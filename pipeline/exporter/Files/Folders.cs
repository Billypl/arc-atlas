/// Folders of the repository, for the files a command reads or writes when you give no path.
static class Folders
{
    static readonly string Pipeline = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../.."));

    public static readonly string DatamineOut = Path.Combine(Pipeline, "datamine/out");
    public static readonly string Maps = Path.Combine(Pipeline, "maps");
}
