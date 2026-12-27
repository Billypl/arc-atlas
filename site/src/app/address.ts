/* ---------- co jest zapisane w adresie za # ---------- */

export interface Address {
  /** adres strony, np. „kettle-v” albo „items” */
  path: string;
  /** #<broń>;lo=… : broń z dodatkami z linku */
  loadout: string | null;
  /** #calc=… : Lista z linku */
  list: string | null;
}

const LOADOUT = ";lo=";
const LIST = "calc=";

function decode(hash: string): string {
  try {
    return decodeURIComponent(hash);
  } catch {
    return hash; // zły zapis %: zostaje jak jest, trafi na „nie ma takiej strony”
  }
}

/** Rozkłada hash (bez #) na adres strony i to, co link niesie ze sobą. */
export function parseAddress(hash: string): Address {
  const text = decode(hash);
  const cut = text.indexOf(LOADOUT);
  const hasLoadout = cut > 0;
  const path = hasLoadout ? text.slice(0, cut) : text;
  const loadout = hasLoadout ? text.slice(cut + LOADOUT.length) : null;
  if (path.startsWith(LIST)) return { path: "list", loadout, list: path.slice(LIST.length) };
  return { path, loadout, list: null };
}
