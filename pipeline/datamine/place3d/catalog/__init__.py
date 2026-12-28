"""Miejsca z modelem 3D, w kolejności zapisu do place-models.json."""
from .emperor import EMPEROR
from .frigate import FRIGATE
from .harvester import HARVESTER, HARVESTER_PAYLOAD
from .wrecks import ASSESSOR, BARON_HUSK, COURIER, DEFORESTER_HUSK, PROBE, ROCKETEER_HUSK, WASP_HUSK

PLACES = {p.id: p for p in (
    FRIGATE, EMPEROR, HARVESTER, HARVESTER_PAYLOAD, ASSESSOR, COURIER, PROBE,
    BARON_HUSK, DEFORESTER_HUSK, ROCKETEER_HUSK, WASP_HUSK)}
