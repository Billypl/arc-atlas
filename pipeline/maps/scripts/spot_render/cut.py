"""What the cut-away of the top view removes above the cut height."""
from collections.abc import MutableMapping
from dataclasses import dataclass


@dataclass
class Cut:
    on: bool = False
    radius: float = 0.0  # m around the spot, 0 = everywhere
    land: bool = True
    rocks: bool = True
    plants: bool = True

    def reaches(self, distance: float) -> bool:
        """`distance`: m from the spot, level. What is farther away stays whole and can hide the spot or the camera"""
        return self.radius <= 0 or distance < self.radius

    def store(self, scene: MutableMapping) -> None:
        """The materials read the numbers kept on the scene (nt.switch)"""
        scene["cut"], scene["cut_r"] = float(self.on), float(self.radius)
        scene["cut_land"], scene["cut_rock"], scene["cut_veg"] = float(self.land), float(self.rocks), float(self.plants)
