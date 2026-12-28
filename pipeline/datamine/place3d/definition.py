"""Z czego składa się opis miejsca (catalog/). Długości w cm w układzie UE, chyba że napisano inaczej."""
import re
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Source:
    """Scena (eksport `scene`) i co z niej brać."""
    scene: str
    want: str = ""              # wzorzec „klasa|bryła”
    origin: str | None = None   # bryła, której położenie jest początkiem wspólnego układu; None: scena już w nim jest
    variant: str | None = None  # „rodzaj:nazwa”; na ekranie jest naraz jeden wariant z rodzaju
    lift: float = 0             # przesunięcie w pionie


@dataclass(frozen=True)
class Part:
    """Rodzaj części (rdzenie, pojemniki…), nie pojedyncza sztuka."""
    k: str
    want: str | None            # wzorzec „klasa|bryła”; None: część bez brył na mapie, wstawia ją machines.py
    anchor: str | None = None   # bryła licząca sztuki; None: część liczy się jako jedna
    least: float = 0            # mniejsze bryły odpadają


@dataclass(frozen=True)
class Room:
    """Obrys z brył `want`, a w nim miejsce i cel wzroku. Punkty w metrach (z w górę)."""
    k: str
    want: str
    eye: tuple[float, float, float]
    look: tuple[float, float, float]
    floor: float | None = None  # obrys nie schodzi niżej


@dataclass(frozen=True)
class Spin:
    """Obrót wokół osi z bryły."""
    seconds: float


@dataclass(frozen=True)
class Slide:
    """Przesunięcie wzdłuż osi bryły; keys to [[czas, ułamek drogi], …], a ostatni czas to okres, po którym model zaczyna od nowa."""
    axis: int
    cm: float
    keys: list


@dataclass(frozen=True)
class Move:
    how: Spin | Slide
    at: tuple[float, float, float] | None = None  # tylko dla zespołu stojącego w tym miejscu


@dataclass(frozen=True)
class Lasers:
    scene: str
    room: str
    covers: tuple[str, ...]     # poziomy z kolejnymi układami osłon


@dataclass(frozen=True)
class Step:
    """Krok do otwarcia miejsca. Miejsca (`at`) i to, co odblokowują (`to`), to nazwy aktorów poziomu albo punkty."""
    k: str
    who: int                    # ile osób trzeba
    at: list
    to: list


@dataclass(frozen=True)
class Steps:
    level: str
    order: tuple[Step, ...]


@dataclass(frozen=True)
class Squad:
    """Skład grupy maszyn: [id przeciwnika, od, do]; `cell` to siatka uproszczenia modelu."""
    mix: list
    cell: float


@dataclass(frozen=True)
class Machines:
    """Stałe maszyny: plik spawnerów i bryła sceny, której położenie na mapie jest początkiem układu."""
    file: str
    scene: str
    origin: str
    squads: dict[str, Squad]


@dataclass(frozen=True)
class Place:
    id: str
    budget: int                 # trójkątów
    sources: tuple[Source, ...] = ()
    skeleton: str | None = None  # zamiast scen: siatka ze szkieletem (eksport `skel`)
    parts: tuple[Part, ...] = ()
    rooms: tuple[Room, ...] = ()
    routes: dict[str, dict] = field(default_factory=dict)
    moves: dict[str, tuple[Move, ...]] = field(default_factory=dict)  # część → ruch jej zespołów
    machines: Machines | None = None
    lasers: Lasers | None = None
    steps: Steps | None = None

    @property
    def variants(self) -> list[str]:
        return [s.variant for s in self.sources if s.variant]

    def kind_of(self, key: str) -> int:
        """Numer części (od 1) dla „klasa|bryła”: pierwszy pasujący wzorzec; 0 to kadłub."""
        return next((i + 1 for i, p in enumerate(self.parts) if p.want is not None and re.search(p.want, key)), 0)
