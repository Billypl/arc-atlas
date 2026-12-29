#!/usr/bin/env python3
"""Resolves the game model of every sidebar group (all maps) for the tooltip thumbnails.

    python3 scripts/thumb_list.py [out_dir=scenes/_thumbs]

Input:  public/data/<Map>.json (group ids, kinds, socket tags), the map_loot build output for the class paths
        (../datamine/out/maploot/<Map>.json) and the raw asset dumps next to it (out/assets).
        <out_dir>/sockets.json (optional, `exporter sockets <out_dir>/meshes.txt <out_dir>/sockets.json`): the static mesh
        sockets parts attach to (a lid on the box's "Lid" socket); run this script again once it exists.
Output: <out_dir>/thumbs.json  {group id: {"class", "kind", "parts": [{"mesh": "/Game/...", "matrix": [16 floats]}]}}
        <out_dir>/meshes.txt   every mesh path in the manifest (input for `exporter meshes`)
Matrices are column-major UE transforms (cm, Z up) in the object's own space, like the scene files.

How a group becomes a model:
  socket          the static mesh carrying the `StaticMeshGameplayTagSocket` with the group's tag (when several
                  meshes carry it, the one placed most often on the maps), plus the container blueprint's visible
                  meshes (the lid, door or drawer) placed at the socket.
  placed / spawn  the visible static mesh components of the blueprint and its parents (SCS nodes and native
                  components), each with its relative transform composed up the attachment chain.
Ground dressing inside the blueprints (grass, twigs, scatter, debris, snow dunes, the Raider Cache's sign) and helper
volumes are left out: the picture is the object alone.
"""
import json
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATAMINE = ROOT.parent / "datamine"
sys.path.insert(0, str(DATAMINE))
from maploot.assets import class_chain, loot_container_das  # noqa: E402
from maploot.files import ASSETS, CACHE, DST  # noqa: E402
from maploot.transforms import IDENT, affine, mul, rel_props, rot_rotator, vec, xform  # noqa: E402

OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "scenes/_thumbs"
MAPS = ["TheDam_02", "Spaceport_01", "BuriedCity_01", "TheBlueGate_01", "RivenTides_01", "FrozenTrail_01", "MountainCompound"]
CONTENT = ASSETS / "PioneerGame/Content"
# set dressing that comes with some blueprints (the grass and twigs around a Raider Cache)
DRESSING = re.compile(r"Scatter|Grass|Twigs?_|Leaves|Decal|Puddle|_Dirt_|Signage|Dune|Debris|_Volume_", re.I)
MESH_TYPES = {"StaticMeshComponent", "EmbarkStaticMeshComponent", "InstancedStaticMeshComponent",
              "HierarchicalInstancedStaticMeshComponent", "SkeletalMeshComponent", "SkeletalMeshStyleComponent"}
missing: set = set()
SOCKETS: dict[str, list] = {}  # mesh path → socket exports (exporter sockets)


def mat16(xf):
    R, t = xf
    return [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, t[0], t[1], t[2], 1]


def obj_name(ref) -> str:
    """"StaticMeshComponent'Default__BP_X_C:Mesh'" / "...:Lid_GEN_VARIABLE'" → "Mesh" / "Lid" """
    s = ref.get("ObjectName", "") if isinstance(ref, dict) else str(ref)
    s = s.split("'", 1)[1].rstrip("'") if "'" in s else s
    return re.split(r"[:.]", s)[-1].removesuffix("_GEN_VARIABLE")


def mesh_path(ref) -> str | None:
    p = ref.get("ObjectPath", "") if isinstance(ref, dict) else ""
    return p.rsplit(".", 1)[0] if p.startswith("/Game/") else None


def model_path(properties: dict) -> str | None:
    """the static or skeletal mesh of a component; materials the blueprint puts on it follow as #<slot>=<material>"""
    path = mesh_path(properties.get("StaticMesh") or properties.get("SkeletalMesh"))
    if not path:
        return None
    materials = [mesh_path(ref) for ref in properties.get("OverrideMaterials") or []]
    return path + "".join(f"#{slot}={material}" for slot, material in enumerate(materials) if material)


def components(cls_path: str) -> dict[str, dict]:
    """component name → {"t": type, "p": merged properties, "parent": name | None}; parents first, children override"""
    comps: dict[str, dict] = {}
    for exp in reversed(class_chain(cls_path, missing, blueprints=True)):
        nodes = {e["Name"]: e for e in exp if e["Type"] == "SCS_Node"}
        for e in exp:
            outer = (e.get("Outer") or {}).get("ObjectName", "")
            native = "Default__" in outer and e["Type"] not in ("SCS_Node",)
            if not (e["Name"].endswith("_GEN_VARIABLE") or native):
                continue
            c = comps.setdefault(e["Name"].removesuffix("_GEN_VARIABLE"), {"t": e["Type"], "p": {}, "parent": None})
            c["p"].update(e.get("Properties") or {})
            if c["p"].get("AttachParent"):
                c["parent"] = obj_name(c["p"]["AttachParent"])
            if c["p"].get("AttachSocketName"):
                c["socket"] = c["p"]["AttachSocketName"]
        for n in nodes.values():  # SCS tree: a node's children hang under its variable; root nodes may name a parent
            p = n.get("Properties") or {}
            var = p.get("InternalVariableName") or obj_name(p.get("ComponentTemplate", ""))
            if var in comps and p.get("ParentComponentOrVariableName"):
                comps[var]["parent"] = p["ParentComponentOrVariableName"]
            if var in comps and p.get("AttachToName") and p["AttachToName"] != "None":
                comps[var]["socket"] = p["AttachToName"]
            for ch in p.get("ChildNodes") or []:
                cn = nodes.get(obj_name(ch))
                cp = (cn or {}).get("Properties") or {}
                cv = cp.get("InternalVariableName")
                if cv in comps:
                    comps[cv]["parent"] = var
                    if cp.get("AttachToName") and cp["AttachToName"] != "None":
                        comps[cv]["socket"] = cp["AttachToName"]
    return comps


def socket_xf(mesh: str | None, name: str):
    """transform of a named socket on a static mesh (identity when unknown)"""
    for e in SOCKETS.get(mesh or "", []):
        p = e.get("Properties") or {}
        if str(p.get("SocketName", e["Name"])).lower() == name.lower():
            return affine(rot_rotator(p.get("RelativeRotation") or {}), vec(p.get("RelativeScale"), 1.0),
                          vec(p.get("RelativeLocation")))
    if mesh in SOCKETS:
        missing.add(f"socket {name} on {mesh.rsplit('/', 1)[-1]}")
    return IDENT


def visible(c) -> bool:
    p = c["p"]
    return p.get("bVisible", True) is not False and not p.get("bHiddenInGame")


def bp_parts(cls_path: str, base=IDENT) -> list[dict]:
    comps = components(cls_path)
    memo: dict[str, tuple] = {}

    def world(name, depth=0):
        if name not in memo:
            c = comps.get(name)
            if c is None:
                return IDENT
            local = rel_props(c["p"])
            if c.get("socket") and c["parent"] in comps:  # attached to a socket of the parent's mesh
                local = mul(socket_xf(model_path(comps[c["parent"]]["p"]), c["socket"]), local)
            memo[name] = mul(world(c["parent"], depth + 1), local) if c["parent"] and depth < 16 else local
        return memo[name]

    def shown(name, depth=0):  # hidden parents (the open crate under the closed one) hide their children
        c = comps.get(name)
        return c is None or depth > 16 or (visible(c) and shown(c["parent"], depth + 1) if c["parent"] else visible(c))

    parts = []
    for name, c in comps.items():
        if c["t"] not in MESH_TYPES:
            continue
        mp = model_path(c["p"])
        if not mp or DRESSING.search(mp.split("#")[0].rsplit("/", 1)[-1]) or not shown(name):
            continue
        insts = [xform(i["TransformData"]) for i in c["p"].get("PerInstanceSMData") or [] if i.get("TransformData")]
        for it in insts or [IDENT]:
            parts.append({"mesh": mp, "xf": mul(base, mul(world(name), it)), "comp": name})
    return parts


def socket_hosts() -> tuple[dict[str, list[str]], dict[str, list[tuple[str, dict]]]]:
    """(tag → [mesh path], mesh path → [(tag, socket properties)]) from every static mesh dump with a loot socket"""
    files = subprocess.run(["grep", "-rl", "--include=*.json", "StaticMeshGameplayTagSocket", str(CONTENT)],
                           capture_output=True, text=True).stdout.split()
    by_tag: dict[str, list] = {}
    by_mesh: dict[str, list] = {}
    for f in files:
        for e in json.loads(Path(f).read_text(encoding="utf-8")):
            if e["Type"] != "StaticMeshGameplayTagSocket":
                continue
            p = e.get("Properties") or {}
            mp = "/Game/" + str(Path(f).relative_to(CONTENT).with_suffix(""))
            for t in p.get("GameplayTags", []):
                if t.startswith("Socket.LootContainer."):
                    by_mesh.setdefault(mp, []).append((t, p))
                    if mp not in by_tag.setdefault(t, []):
                        by_tag[t].append(mp)
    return by_tag, by_mesh


def mesh_use() -> Counter:
    """how often each static mesh is referenced in the scanned levels (picks the usual host among several)"""
    n = Counter()
    rx = re.compile(r"StaticMesh'(SM_[^']+)'")
    for m in MAPS:
        f = CACHE / f"{m}.json"
        if f.exists():
            n.update(rx.findall(f.read_text(encoding="utf-8")))
    return n


def main():
    sf = OUT / "sockets.json"
    if sf.exists():
        SOCKETS.update(json.loads(sf.read_text(encoding="utf-8")))
    groups: dict[str, dict] = {}
    for m in MAPS:
        f = ROOT / f"public/data/{m}.json"
        src = DST / f"{m}.json"
        if not f.exists() or not src.exists():
            continue
        cls = {g["id"]: g.get("class") for g in json.loads(src.read_text(encoding="utf-8"))["groups"]}
        for g in json.loads(f.read_text(encoding="utf-8"))["groups"]:
            groups.setdefault(g["id"], {"kind": g["kind"], "tag": g.get("tag"), "class": cls.get(g["id"]), "maps": []})["maps"].append(m)

    hosts, host_socks = socket_hosts()
    das = loot_container_das()
    use = mesh_use() if any(len(hosts.get(g["tag"], [])) > 1 for g in groups.values() if g["tag"]) else Counter()
    manifest, skipped = {}, {}
    for gid, g in sorted(groups.items()):
        parts = []
        if g["kind"] == "socket":
            hs = hosts.get(g["tag"]) or []
            if hs:
                mp = max(hs, key=lambda h: use[h.rsplit("/", 1)[-1]])
                parts.append({"mesh": mp, "xf": IDENT, "comp": "host"})
                # every loot socket of the host gets its container (a locker bank has a door per socket, a kitchen
                # counter lids with other tags): without them the picture shows open holes. Only the group's own
                # parts count as "the opening" the camera faces.
                for tag, sock in host_socks[mp]:
                    cls = g["class"] if tag == g["tag"] else (das.get(tag) or [None])[0]
                    if not cls:
                        continue
                    at = affine(rot_rotator(sock.get("RelativeRotation") or {}), vec(sock.get("RelativeScale"), 1.0),
                                vec(sock.get("RelativeLocation")))
                    for p in bp_parts(cls, at):
                        if p["mesh"] != mp:
                            parts.append(p if tag == g["tag"] else {**p, "comp": "other"})
        elif g["class"]:
            parts = bp_parts(g["class"])
        if not parts:
            skipped[gid] = "no class path" if not g["class"] else "no tagged mesh" if g["kind"] == "socket" else "no visible static mesh"
            continue
        manifest[gid] = {"kind": g["kind"], "class": g["class"], "tag": g["tag"], "maps": g["maps"],
                         "parts": [{"mesh": p["mesh"], "comp": p["comp"], "matrix": [round(v, 5) for v in mat16(p["xf"])]} for p in parts]}

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "thumbs.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    meshes = sorted({p["mesh"] for v in manifest.values() for p in v["parts"]})
    (OUT / "meshes.txt").write_text("\n".join(meshes) + "\n", encoding="utf-8")
    print(f"{len(manifest)} groups with a model, {len(meshes)} meshes → {OUT}")
    for gid, why in sorted(skipped.items()):
        print(f"  skipped {gid}: {why}")
    if missing:
        print(f"  {len(missing)} assets missing from the dumps: {', '.join(sorted(missing)[:8])}")


if __name__ == "__main__":
    main()
