#!/usr/bin/env python3
"""Czyta odszyfrowany PrecompiledScript.Cache (moduły AngelScript): sprawdza układ do ostatniego bajtu i liczy klasy.

Użycie: python3 -I parse_asmodules.py out/PioneerGame/Script/decrypted/PrecompiledScript_decrypted.bin
Plik robi decrypt_cache.py; opis w EXTRACTING.md. Nazwy pól to nasze odczytanie układu: pola, których znaczenia nie
znamy, są czytane i pomijane.
"""
import struct
import sys
from collections.abc import Callable
from pathlib import Path

COUNT_AT = 20    # liczba modułów (u32) w nagłówku
MODULES_AT = 24  # początek modułów
MAX_LIST = 200_000
MAX_TABLE = 5_000_000
MAX_TEXT = 1_000_000
MAX_KEY = 100_000
MEMBER_FLAGS = 4         # pole ma listy znaczników
REPLICATED = 1 << 12     # i jeszcze jeden bajt


class LayoutError(Exception):
    """Bajty nie pasują do układu, który znamy."""


class Reader:
    """Czyta kolejne wartości od `pos`."""

    def __init__(self, data: bytes, pos: int):
        self.data, self.pos = data, pos

    def _unpack(self, form: str, size: int) -> int:
        value = struct.unpack_from(form, self.data, self.pos)[0]
        self.pos += size
        return value

    def i32(self) -> int:
        return self._unpack("<i", 4)

    def u64(self) -> int:
        return self._unpack("<Q", 8)

    def u8(self) -> int:
        value = self.data[self.pos]
        self.pos += 1
        return value

    def flag(self) -> int:
        value = self.i32()
        if value not in (0, 1):
            raise LayoutError(f"bool {value} @{self.pos - 4:#x}")
        return value

    def count(self, most: int = MAX_LIST) -> int:
        value = self.i32()
        if not 0 <= value <= most:
            raise LayoutError(f"count {value} @{self.pos - 4:#x}")
        return value

    def text(self) -> str:
        """Długość, znaki i zero na końcu; pusty tekst to sama długość."""
        length = self.count(MAX_TEXT)
        if not length:
            return ""
        chars = self.data[self.pos:self.pos + length]
        if self.data[self.pos + length] != 0 or 0 in chars:
            raise LayoutError(f"sia @{self.pos - 4:#x}")
        self.pos += length + 1
        return chars.decode("cp1252", "replace")

    def key(self) -> str:
        """FString: długość liczy się razem z zerem na końcu."""
        length = self.i32()
        if length < 0 or length > MAX_KEY:
            raise LayoutError(f"fstr {length} @{self.pos - 4:#x}")
        chars = self.data[self.pos:self.pos + length - 1] if length else b""
        self.pos += length
        return chars.decode("cp1252", "replace")

    def list_of(self, read: Callable) -> list:
        return [read() for _ in range(self.count())]

    def table(self, key: Callable, value: Callable) -> dict:
        return dict((key(), value()) for _ in range(self.count(MAX_TABLE)))

    def skip(self, *reads: Callable) -> None:
        """Pola, których wartości nie są potrzebne."""
        for read in reads:
            read()

    def skip_lists(self, *reads: Callable) -> None:
        for read in reads:
            self.list_of(read)


class ModuleReader(Reader):
    """Moduły skryptu: funkcje, klasy, wyliczenia, zmienne globalne i importy."""

    def data_type(self) -> tuple[int, int, int]:
        return self.u64(), self.u8(), self.u8()

    def function(self) -> dict:
        found = {"name": self.text(), "ns": self.text(), "ret": self.data_type()}
        self.skip_lists(self.data_type, self.text, self.i32, self.text)
        found["traits"] = self.i32()
        found["bc"], found["bcrefs"] = self.list_of(self.i32), self.list_of(self.i32)
        self.skip(self.i32)
        self.skip_lists(self.u64, self.i32)
        self.skip(self.i32)
        self.skip_lists(self.i32, self.i32, self.i32)
        self.skip(self.i32)
        found["id"] = self.i32()
        self.skip(self.i32)
        self.skip_lists(self.i32)
        found["uf"] = self.u8()
        if found["uf"]:
            self.skip(self.text)
            self.skip_lists(self.text, self.text)
            self.skip(self.i32)
        return found

    def member(self) -> tuple[str, tuple, int]:
        name, data_type, flags = self.text(), self.data_type(), self.i32()
        if flags & MEMBER_FLAGS:
            self.skip_lists(self.text, self.text)
            if flags & REPLICATED:
                self.skip(self.u8)
        return name, data_type, flags

    def script_class(self) -> dict:
        found = {"name": self.text(), "ns": self.text(), "flags": self.i32()}
        found["props"], found["methods"] = self.list_of(self.member), self.list_of(self.function)
        self.skip_lists(self.i32)
        self.skip(self.u64, self.u64)
        found["ctors"] = self.list_of(self.function)
        self.skip_lists(self.u64, self.u64, self.function, self.i32)
        if self.flag():
            self.unreal_class(found)
        return found

    def unreal_class(self, found: dict) -> None:
        """Dopisek klasy, która jest też klasą Unreala."""
        found["super"], found["codesuper"] = self.text(), self.text()
        self.skip(*[self.flag] * 7, self.text, self.text, self.flag)
        self.skip_lists(self.text, self.text)
        self.skip(self.text)

    def enum(self) -> None:
        self.skip(self.text, self.text)
        self.skip_lists(self.text, self.i32)

    def global_variable(self) -> None:
        self.skip(self.text, self.text, self.data_type)
        if self.flag():
            return
        if self.flag():
            self.skip(self.u64)
        else:
            self.skip(self.flag, self.function)

    def module(self) -> dict:
        found = {"name": self.text(), "fns": self.list_of(self.function), "classes": self.list_of(self.script_class)}
        self.skip_lists(self.enum, self.global_variable)
        self.skip(self.text)
        self.skip_lists(self.text, self.text)
        found["file"] = self.text()
        self.skip_lists(self.text)
        return found


def read_modules(reader: ModuleReader, count: int) -> list[tuple[str, dict]]:
    """[(klucz, moduł)]; na pierwszym, który nie pasuje do układu, kończy i pisze, gdzie to było."""
    modules, start = [], reader.pos
    try:
        for _ in range(count):
            start = reader.pos
            modules.append((reader.key(), reader.module()))
        print("OK modules", count, "end", hex(reader.pos), "size", hex(len(reader.data)))
    except (LayoutError, struct.error, IndexError) as e:
        print("FAIL module index", len(modules), "start", hex(start), "at", hex(reader.pos), e)
        if modules:
            print("prev", modules[-1][0])
    return modules


def read_tail(r: ModuleReader) -> dict[str, int]:
    """Tablice odwołań za modułami; zwraca liczbę wpisów w każdej."""
    def script_type() -> tuple:
        return r.text(), r.text(), r.text(), r.list_of(r.data_type)

    def script_function() -> tuple:
        return r.text(), r.text(), r.text(), r.flag(), r.flag(), r.u64(), r.list_of(r.data_type), r.data_type()

    def script_global() -> tuple:
        return r.text(), r.text(), r.text(), r.flag()

    def script_property() -> tuple:
        return r.text(), r.i32()

    return {
        "types": len(r.table(r.u64, script_type)),
        "typeids": len(r.table(r.i32, r.u64)),
        "funcs": len(r.table(r.u64, script_function)),
        "funcids": len(r.table(r.i32, r.u64)),
        "globals": len(r.table(r.u64, script_global)),
        "names": len(r.list_of(r.text)),
        "props": len(r.table(r.u64, script_property)),
    }


def main(path: str) -> None:
    data = Path(path).read_bytes()
    reader = ModuleReader(data, MODULES_AT)
    modules = read_modules(reader, struct.unpack_from("<I", data, COUNT_AT)[0])
    tail = read_tail(reader)
    print("tail:", *(x for item in tail.items() for x in item), "EOF", reader.pos == len(data))
    classes = [c for _, module in modules for c in module["classes"]]
    defaults = [f for c in classes for f in c["methods"] if f["name"] == "__InitDefaults"]
    print("classes", len(classes), "InitDefaults", len(defaults))


if __name__ == "__main__":
    main(sys.argv[1])
