// Szukanie na mapie: jedyna droga do przedmiotu dla klawiatury (kropek jest kilkaset, więc nie wchodzą w kolejność Tab).
import { $, $opt, esc } from "../../../shared/dom";
import { t } from "../texts";

/** Dokładna nazwa, a przy szukaniu fragmentu najkrótsza, która go zawiera. */
export function findName(names: string[], typed: string, hasFragments: boolean): string | undefined {
  const wanted = typed.trim().toLowerCase();
  const exact = names.find(name => name.toLowerCase() === wanted);
  if (exact || !hasFragments || !wanted) return exact;
  return names.filter(name => name.toLowerCase().includes(wanted)).sort((a, b) => a.length - b.length)[0];
}

/** Pisanie pokazuje przedmiot po pełnej nazwie, Enter także po fragmencie. */
export function bindFind(names: string[], locate: (name: string) => void): void {
  const field = $<HTMLInputElement>("#mfind");
  const sorted = [...names].sort((a, b) => a.localeCompare(b));
  $("#mnames").innerHTML = sorted.map(name => `<option value="${esc(name)}"></option>`).join("");
  field.oninput = () => {
    const name = findName(names, field.value, false);
    field.setCustomValidity("");
    if (name) locate(name);
  };
  field.onkeydown = event => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const name = findName(names, field.value, true);
    const isMissing = field.value.trim() !== "" && !name;
    field.setCustomValidity(isMissing ? t("map.findNone") : "");
    field.reportValidity();
    if (!name) return;
    locate(name);
    $opt("#mopen")?.focus();
  };
}
