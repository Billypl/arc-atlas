"""Colours as Blender wants them: linear RGB."""
import math


def srgb(rgb: list[float]) -> list[float]:
    """0-255 sRGB → linear"""
    return [(v / 255) / 12.92 if v / 255 <= 0.04045 else ((v / 255 + 0.055) / 1.055) ** 2.4 for v in rgb]


def kelvin(temperature: float) -> list[float]:
    """Colour of light with the given temperature"""
    k = temperature / 100
    warm = k <= 66
    red = 255 if warm else 329.698727446 * (k - 60) ** -0.1332047592
    green = 99.4708025861 * math.log(k) - 161.1195681661 if warm else 288.1221695283 * (k - 60) ** -0.0755148492
    blue = 255
    if k <= 19:
        blue = 0
    elif k < 66:
        blue = 138.5177312231 * math.log(k - 10) - 305.0447927307
    return srgb([min(255, max(0, v)) for v in (red, green, blue)])
