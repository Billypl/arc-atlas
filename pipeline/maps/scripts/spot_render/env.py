"""Options from the environment. Each one is read, and explained, in the module that uses it."""
import os


def number(name: str, default: float) -> float:
    return float(os.environ.get(name, default))


def whole(name: str, default: int) -> int:
    return int(os.environ.get(name, default))


def switched(name: str, default: bool = True) -> bool:
    """NAME=0 turns off what is on by default, NAME=1 turns on what is off"""
    value = os.environ.get(name)
    if value is None:
        return default
    return value != "0" if default else value == "1"


def text(name: str, default: str = "") -> str:
    return os.environ.get(name, default)


def numbers(name: str, default: str) -> list[int]:
    """"1,2,3" """
    return [int(x) for x in os.environ.get(name, default).split(",")]
