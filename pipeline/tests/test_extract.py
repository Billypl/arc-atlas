"""Przeliczenia z pipeline/datamine/weapon_data (bez eksportu gry)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "datamine"))
from weapon_data import effects, levels  # noqa: E402


class FxLine(unittest.TestCase):
    def test_ops(self):
        base = {"FireRate": 500, "CriticalDamageMultiplier": 2.5, "EquipTime": 0.6}
        self.assertEqual(effects.fx_line("FireDispersionMax", "AddMult", 0.5, base), "50% Increased Max Shot Dispersion")
        self.assertEqual(effects.fx_line("ClipSize", "Add", -4.0, base), "-4 Magazine Size")
        self.assertEqual(effects.fx_line("ReloadTime", "Add", 2.0, base), "+2s Reload Time")
        # Add na statystyce opisywanej procentem: względem bazy broni
        self.assertEqual(effects.fx_line("FireRate", "Add", 300.0, base), "60% Increased Fire Rate")
        self.assertEqual(effects.fx_line("CriticalDamageMultiplier", "Add", -1.0, base), "40% Reduced Headshot Damage Multiplier")
        self.assertEqual(effects.fx_line("PhysicalDamage", "Multiply", 0.3, base), "70% Reduced Projectile Damage")
        # mniejszy mnożnik odległości = obrażenia spadają dalej
        self.assertEqual(effects.fx_line("FalloffDistance", "AddMult", -0.2, base), "20% Increased Distance Until Damage Falloff")

    def test_parse(self):
        self.assertEqual(effects.parse_line("200% Increased Damage vs ARC Armor (1.5x)"), ("damage vs arc armor", 200.0, "%"))
        self.assertEqual(effects.parse_line("+5s Tracking Duration"), ("tracking duration", 5.0, "s"))
        self.assertEqual(effects.parse_line("+1 Shells Loaded at a time")[0], "bullets loaded at a time")


class Levels(unittest.TestCase):
    def test_apply(self):
        self.assertAlmostEqual(levels.apply(45, "AddMult", -0.15), 38.25)
        self.assertEqual(levels.apply(60, "Add", 15), 75)
        self.assertAlmostEqual(levels.apply(3.5, "Multiply", 1.2), 4.2)


if __name__ == "__main__":
    unittest.main()
