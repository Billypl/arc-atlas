"""Terrain paint layers lie on top of each other: the weights of one spot add up to 2 or 3, the base layer is at 100 %
under everything (dirt under the dunes on Riven Tides). stack() turns them into what is visible. The order is not in
the cook; it was read off the in-game map image (which brightness wins where two layers overlap) and the names.
"""
import re

import numpy as np

ORDER = [  # bottom → top
    r'South_Dirt(_2)?$|GravelRough$|Dirt_01', r'South_Coarse', r'GravelRough_01', r'VolcanicRed_Coarse|VolcanicBlack', r'VolcanicRed_Fine',
    r'ForestTwigs', r'South_Dirt_Gravel', r'BaseMeadow', r'^Grass', r'South_Dunes', r'South_Sand', r'South_Fine', r'^Forest_', r'Sulfur',
    r'GravelSoil', r'GravelFine', r'Beach_Grass|Generic_Grass|Shrub|North_Grass', r'Beach_01', r'Ocean_Floor', r'ForestLeaves',
    r'^Snow_01', r'^Snow_02', r'^Snow_03',
]


TILE = 1008  # quads of one terrain colour map tile
ORIGIN = {'TheBlueGate_01': (-2, -2)}  # section base (in tiles) of colour map tile x0_y0, where it is not 0
GRASS_TINT = (92, 104, 58)  # sRGB, grass layers without a texture


def rank(name):
    n = re.sub('_LayerInfo', '', name)
    return next((i for i, rx in enumerate(ORDER) if re.search(rx, n)), len(ORDER))


def stack(names, planes):
    """uint8 weights (layers, …) → uint8 visible share of each layer; the visibility (hole) layer is left as it is"""
    left, out = np.ones(planes.shape[1:], np.float32), planes.copy()
    for i in sorted(range(len(names)), key=lambda i: -rank(names[i])):
        if 'Visibility' in names[i]:
            continue
        if re.search('North_Snow', names[i]):  # the winter variant's snow
            out[i] = 0
            continue
        w = planes[i] / 255.0
        out[i] = np.round(255 * w * left)
        left = left * (1 - w)
    return out
