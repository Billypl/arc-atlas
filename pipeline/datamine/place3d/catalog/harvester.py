"""Kombajn (harvester) i jego ładunek."""
from ..definition import Part, Place, Source

HARVESTER = Place(
    id="harvester",
    budget=60000,
    sources=(Source("11X09U0CD11KIH9CBHFDHDU9U", r"Harvester|\|SM_CoreBase_01_A", "SM_Harvester_01_A"),),
    parts=(
        Part("yellow", r"^BP_HarvesterWeakPoint_C", "SM_Harvester_01_Weakpoint_01"),
        Part("loot", r"^BP_HarvesterLocker", "SM_Harvester_01_Hatch"),
        Part("slot", r"^BP_HarvesterPowerCell_C", "SM_Harvester_01_PowerCell_01_A"),
        Part("pillar", r"^BP_HarvesterCore_C"),
        Part("lift", r"^BP_HarvesterPlatform_C", "SM_Harvester_01_Elevator_01"),
    ),
)

HARVESTER_PAYLOAD = Place(
    id="harvester-payload",
    budget=14000,
    sources=(Source("BP_CollectorTransmitterPanel"),),
    parts=(Part("breach", r"_Lid_", "SM_CollectorTransmitterPanel_01_Lid_A"),),
)
