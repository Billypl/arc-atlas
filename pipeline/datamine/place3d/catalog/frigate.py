"""Fregata: części i kolejność kroków do ładunku."""
from ..definition import Part, Place, Source, Step, Steps

core = "BP_FrigatePowerCore_C_{}".format
button = "BP_FrigateBridgeInteraction_C_{}".format
latch = "BP_Frigate_CargoLatch_C_{}".format
beam = "BP_FrigatePlatform_Beams_02_C_{}".format
door = "BP_InteractiveDoor_Walker_01_C_{}".format
weak_point = "BP_FrigateWeakPoint_C_{}".format
GATE = (12300, 0, 2000)  # środek dachowej bramy; sam aktor stoi w zerze
DRUMS = [(14313, 0, -765), (12804, 0, -765)]

# Kolejność i połączenia z PowerOutSoftConnections, RequiredWeakPoints i SoftLatchActors; opis w EXTRACTING.md §8.
ORDER = (
    Step("lift", 2, [button(2), button(5)], ["BP_FrigatePlatform_Bridge_C_0"]),
    Step("three", 3, [(-187, 887, -1921), (-1071, -12, -1921), (-187, -887, -1921)], ["BP_Frigate_BreachableCore_C_0"]),
    Step("pair", 1, [core(7)], ["BP_FrigateHull_Gate_C_1"]),
    Step("bridge", 2, [button(14), button(1), button(6), button(3)],
         ["BP_FrigatePlatform_Bridge_01_C_0", "BP_FrigatePlatform_Bridge_01_C_3"]),
    Step("ladder", 1, [button(4), button(15)], ["BP_Frigate_ClimbableArray_C_0", "BP_Frigate_ClimbableArray_flipped_C_0"]),
    Step("deck", 1, [core(0), core(2), core(1), core(6), beam(2)], [GATE]),
    Step("doors", 1, [weak_point(i) for i in (11, 7, 14, 45, 8, 13, 35, 39, 15, 32, 6, 0, 43, 41, 12, 9)],
         [door(i) for i in (0, 10, 6, 7)]),
    Step("inner", 1, [beam(i) for i in (0, 1, 3, 4)], [latch(i) for i in range(4)]),
    Step("latch", 2, [latch(i) for i in range(4)], DRUMS),
    Step("drum", 2, DRUMS, ["BP_PreciousCargo_C_0"]),
)

FRIGATE = Place(
    id="frigate",
    budget=150000,
    sources=(Source("LI_FrigateBlockout_Packed"),),
    parts=(
        Part("shield", r"^BP_FrigatePowerCoreShield_C", "SM_Arc_CoreShield_01_A"),
        Part("yellow", r"^BP_FrigateWeakPoint_C", "SM_Harvester_01_Weakpoint_01"),
        Part("loot", r"^BP_LootContainer_Frigate", "SM_Arc_ParasiticContainer_01_A"),
        Part("latch", r"^BP_Frigate_Cargo(Latch|Ratchet)_C", "SM_Frigate_Interaction"),
        Part("button", r"^BP_Frigate(BridgeInteraction|_BreachableCore)_C\|SM_Arc_InteractionPoint",
             "SM_Arc_InteractionPoint_01_Base_A"),
        Part("cargo", r"\|SM_Frigate_InteriorCargo|^BP_Frigate_Cargo(Gate|SideDoor)"),
    ),
    steps=Steps("PioneerGame/Content/Pioneer/Interactables/Frigate/LI_FrigateBlockout_Packed", ORDER),
)
