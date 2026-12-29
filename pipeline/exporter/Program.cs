// Exports from the packed files of ARC Raiders. One program for the wiki data (datamine/) and the loot map (maps/).
//   dotnet run --project <path to pipeline/exporter> -- <command> …      paths of files are relative to your folder
//
// Any files; <files> is a regular expression on the path inside the paks, or @list: a text file with exact paths
//   list <files>                              paths only, to look around
//   json <files> [outDir]                     packages (.uasset, .umap) as JSON
//   raw <files> [outDir]                      other files (ini, json, csv …) byte for byte
//   locres <files> [outDir]                   translations: {namespace: {key: text}}, one file per language
//   show <package>                            one package as JSON on the screen
//   file <path> <outFile>                     one file byte for byte, e.g. PioneerGame/Config/DefaultEngine.ini
// 3D models for the site (datamine/)
//   skel <files> [outDir]                     models with a skeleton, geometry only (Models/SkelExport.cs)
//   scene <files> [outDir]                    all shapes of a level or a blueprint, placed as in the game (Models/SceneExport.cs)
// The loot map (maps/)
//   textures [files] [outDir]                 in-game map images → WebP + materials.json
//   items [outFile] [iconDir]                 items: where they can be placed, name keys, icons (search by item)
//   masks [outFile]                           where each level image has a drawn plan (cache/level-masks.json)
// The 3D renders (maps/): <listFile> has one asset per line, <outDir> is public/assets3d
//   meshes <listFile> <outDir>                static and skeletal meshes with their base colour, normal and lidar textures
//   landscape <listFile> <outDir>             terrain tiles with the weights of the paint layers
//   matparams <listFile> <outDir>             material parameters for decals and masks
//   sockets <listFile> <outFile>              sockets of static meshes (where parts of a blueprint attach)
//   texarray <texture array> <outDir>         one WebP per slice
//   retex <texture dir> <outDir> <part> <parts>   every texture of a folder exported again at the size it has
// Where the game files come from: Files/GameFiles.cs.
using CUE4Parse.FileProvider;

var command = args.ElementAtOrDefault(0) ?? "";
string? Optional(int i) => args.ElementAtOrDefault(i);
string Arg(int i) => Optional(i) ?? throw new ArgumentException($"{command}: argument {i} is missing, see the top of Program.cs");

if (command == "masks")  // reads the exported map images, no game files
{
    LevelMasks.Run(Optional(1));
    return 0;
}

var commands = new Dictionary<string, Action<IFileProvider>>
{
    ["list"] = game => PackedFiles.List(GameFiles.Select(game, Optional(1))),
    ["json"] = game => PackedFiles.SaveJson(game, GameFiles.Select(game, Optional(1)), Optional(2) ?? Folders.DatamineOut),
    ["raw"] = game => PackedFiles.SaveRaw(game, GameFiles.Select(game, Optional(1)), Optional(2) ?? Folders.DatamineOut),
    ["locres"] = game => Translations.Run(game, GameFiles.Select(game, Optional(1)), Optional(2) ?? Folders.DatamineOut),
    ["show"] = game => PackedFiles.Show(game, Arg(1)),
    ["file"] = game => PackedFiles.SaveOne(game, Arg(1), Arg(2)),
    ["skel"] = game => SkelExport.Run(game, GameFiles.Select(game, Optional(1)), Optional(2) ?? Folders.DatamineOut),
    ["scene"] = game => SceneExport.Run(game, GameFiles.Select(game, Optional(1)), Optional(2) ?? Folders.DatamineOut),
    ["textures"] = game => MapImages.Run(game, Optional(1), Optional(2)),
    ["items"] = game => ItemsExport.Run(game, Optional(1), Optional(2)),
    ["meshes"] = game => MeshExport.Run(game, Arg(1), Arg(2)),
    ["landscape"] = game => LandscapeExport.Run(game, Arg(1), Arg(2)),
    ["matparams"] = game => MaterialParameters.Run(game, Arg(1), Arg(2)),
    ["sockets"] = game => Sockets.Run(game, Arg(1), Arg(2)),
    ["texarray"] = game => TextureArray.Run(game, Arg(1), Arg(2)),
    ["retex"] = game => TexturesAgain.Run(game, Arg(1), Arg(2), int.Parse(Arg(3)), int.Parse(Arg(4))),
};
if (!commands.TryGetValue(command, out var run))
{
    Console.Error.WriteLine($"Commands: {string.Join(", ", commands.Keys)}, masks. Their arguments are at the top of Program.cs.");
    return 1;
}
run(await GameFiles.Open());
return 0;
