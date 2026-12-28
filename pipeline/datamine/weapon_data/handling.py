"""Zachowanie broni z zasobów danych: spadek obrażeń, odrzut (DA_RecoilProfile_*) i rozrzut (DA_DispersionState_*)."""
from pathlib import Path

from .exports import known, load, rounded


def falloff(path: Path | None) -> list | None:
    """Krzywa spadku obrażeń: [[metry, mnożnik], …]."""
    if not path or not path.exists():
        return None
    for e in load(path):
        points = ((e.get("Properties") or {}).get("FloatCurve") or {}).get("Keys")
        if points:
            # czas w cm (jednostki UE) -> metry
            return [[round(k["Time"] / 100, 2), round(k["Value"], 3)] for k in points]
    return None


def curve_keys(curve: dict | None) -> list:
    return ((curve or {}).get("EditorCurveData") or {}).get("Keys") or []


def recoil(profile: dict) -> dict | None:
    """Krzywe odrzutu: czas = numer strzału, wartość = skumulowany kąt (°). Pionowo rośnie, poziomo się waha."""
    p = profile.get("Profile") or {}
    pitch, yaw = curve_keys(p.get("RecoilCurvePitch")), curve_keys(p.get("RecoilCurveYaw"))
    if not pitch:
        return None
    last = pitch[-1]
    return known({
        "v": round(last["Value"], 2),
        "n": max(1, round(last["Time"])),
        "h": round(max((abs(k["Value"]) for k in yaw), default=0), 2),
        "ads": rounded(p.get("AdsGainMultiplier"), 2),
    })


def dispersion(profile: dict) -> dict | None:
    """Rozrzut w stopniach: z biodra w różnych postawach, przyrost na strzał, maksimum, powrót (°/s)."""
    s = profile.get("Settings") or {}
    if not s:
        return None

    def of(stance: str) -> float | None:
        return rounded((s.get(stance) or {}).get("Dispersion"), 2)

    gain = [k["Value"] for k in curve_keys(s.get("FireDispersionGainPattern"))]
    return known({
        "stand": of("Standing"), "crouch": of("Crouching"), "move": of("StandMoving"), "sprint": of("Sprinting"),
        # celowanie: rozrzut × skala (ustawienie postawy nadpisuje ogólne)
        "ads": rounded((s.get("Standing") or {}).get("ZoomDispersionScale", s.get("ZoomDispersionScale")), 2),
        "gain": rounded(max(gain), 2) if gain else None,
        "max": rounded(s.get("MaxDispersion"), 2),
        "rec": rounded(s.get("RecoverySpeed"), 2),
    })
