"""Messages of the renderer, with times. Monotonic: the WSL2 wall clock jumps back by seconds."""
import time

import bpy

from . import env

PROF = env.switched("PROF", False)  # PROF=1: print 'PROF <phase> <seconds>' per build/render phase
DEBUG = bool(env.text("DEBUGCAM"))
# Cycles status text → class: sync, BVH, images, kernels, samples, denoise
CYCLES_PHASES = (
    ("Sample", "pathtrace"), ("Denois", "denoise"), ("BVH", "bvh"), ("Image", "images"), ("kernel", "kernels"),
    ("Shader", "shaders"), ("Finished", "finished"), ("Updating", "update"), ("Copying", "update"), ("Applying", "update"),
    ("Initializing", "init"), ("Waiting", "init"))


class Clock:
    def __init__(self):
        self.restart()

    def restart(self) -> None:
        self.start = self.last = time.monotonic()

    def elapsed(self) -> float:
        return time.monotonic() - self.start

    def phase(self, name: str) -> None:
        """The end of a phase."""
        if PROF:
            now = time.monotonic()
            print(f"PROF {name} {now - self.last:.2f}", flush=True)
            self.last = now


clock = Clock()  # of the current spot


def say(text: str) -> None:
    print(text, flush=True)


def debug(text: str) -> None:
    """Details of the camera search"""
    if DEBUG:
        say(text)


def say_timed(text: str) -> None:
    say(f"{text}  {clock.elapsed():.1f}s")


def profile_cycles() -> None:
    """Prints Cycles' own phases with their time since the start of the spot."""
    last = None

    def on_status(status: str) -> None:
        nonlocal last
        tail = status.split("|")[-1].strip()
        phase = next((name for word, name in CYCLES_PHASES if word in tail), "sync_objects")
        if phase != last:
            last = phase
            say(f"PROFR {clock.elapsed():.2f} {phase}")

    bpy.app.handlers.render_stats.clear()  # one handler, not one per shot
    bpy.app.handlers.render_stats.append(on_status)
