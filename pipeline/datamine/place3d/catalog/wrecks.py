"""Sondy, wraki i kurier: pojedyncze blueprinty z klapami do wyważenia."""
from ..definition import Part, Place, Source

ASSESSOR = Place(
    id="assessor",
    budget=16000,
    skeleton="SK_Probe_02",
    parts=(Part("breach", r"^Hatch_"),),
)
COURIER = Place(
    id="courier",
    budget=12000,
    sources=(Source("BP_ARC_CargoShip"),),
    parts=(Part("breach", r"Hatch", "SM_CargoDrop_Hatch_01_A"),),
)
PROBE = Place(
    id="probe",
    budget=14000,
    sources=(Source("BP_ProbeCrashed_02"),),
    parts=(Part("breach", r"Hatch", "SM_ProbeCrashed_01_Hatch_01_A"),),
)
BARON_HUSK = Place(
    id="baron-husk",
    budget=14000,
    sources=(Source("BP_Husk_BaronHead_WA"),),
    parts=(Part("breach", r"_(Hatch|Lid|Bolt)_", "SM_EnemyWreck_01_Lid_A"),),
)
DEFORESTER_HUSK = Place(
    id="deforester-husk",
    budget=24000,
    sources=(Source("BP_DeforesterHusk"),),
)
ROCKETEER_HUSK = Place(
    id="rocketeer-husk",
    budget=12000,
    sources=(Source("BP_ARCHusk_Medium_WA"),),
    parts=(Part("breach", r"_Lid_", "SM_EnemyWreck_Lid_02"),),
)
WASP_HUSK = Place(
    id="wasp-husk",
    budget=10000,
    sources=(Source("BP_ARCHusk_Small_WA"),),
    parts=(Part("breach", r"_Lid_", "SM_EnemyWreck_Lid_03_A"),),
)
