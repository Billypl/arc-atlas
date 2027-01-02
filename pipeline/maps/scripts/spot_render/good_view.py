"""Is a view so clear that the eye camera need not look for a closer place (no Blender here)."""


def is_clear(seen: float, crowded: float, walls: int, is_indoors: bool) -> bool:
    """Indoors a wall in between means another room or the street: the beam above the roof alone can make the spot "seen"."""
    if is_indoors and walls:
        return False
    return seen >= 0.75 and crowded <= 0.25
