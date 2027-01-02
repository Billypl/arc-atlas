"""Land that is a mesh (rocks, cliffs, snow drifts), told by "material instance|root material" names. No Blender."""
import re

from . import env

# Frozen Trail has root materials of its own. Not known here, its drifts and cliffs passed for buildings: a drift over the
# spot was its roof, and the cut of the top view took the hillside away, with a black hole behind it (747, 895, 960).
# M_SnowPile_01 is the snow on the roofs: it goes with them
LAND = r"M_(?:FZT_)?Nature|M_FZT_SnowPiles"
# tree trunks and bush stems are M_Nature too (M_Nature_01_TreeTrunk) but go with their leaves: kept with the land they
# stood as bare branches in front of the spot (106). TRUNK_ROCK=1: old
ROCK = re.compile(rf"\|(?:{LAND})" + ("" if env.switched("TRUNK_ROCK", False) else r"(?!\w*TreeTrunk)"))
NATURE = re.compile(rf"\|(?:{LAND}|M_Vegetation)")
NOT_BUILT = re.compile(NATURE.pattern + "|beam|ring|marker|loot_")
