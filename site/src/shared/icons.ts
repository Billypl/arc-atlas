// Ikony: własne SVG w jednej grubości kreski (1.75 na siatce 16), kolor z currentColor. Zawsze aria-hidden:
// znaczenie niesie tekst albo aria-label przycisku.
const P = {
  search: `<circle cx="7" cy="7" r="4.75"/><path d="M10.5 10.5 14 14"/>`,
  moon: `<path d="M13.25 9.6A5.75 5.75 0 0 1 6.4 2.75a5.75 5.75 0 1 0 6.85 6.85Z"/>`,
  sun:
    `<circle cx="8" cy="8" r="3"/>`
    + `<path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.06 1.06M11.54 11.54l1.06 1.06M3.4 12.6l1.06-1.06M11.54 4.46l1.06-1.06"/>`,
  more:
    `<circle cx="3.25" cy="8" r=".9" fill="currentColor"/><circle cx="8" cy="8" r=".9" fill="currentColor"/>`
    + `<circle cx="12.75" cy="8" r=".9" fill="currentColor"/>`,
  plus: `<path d="M8 3v10M3 8h10"/>`,
  minus: `<path d="M3 8h10"/>`,
  close: `<path d="m4 4 8 8M12 4l-8 8"/>`,
  play: `<path d="M4.5 3v10l8-5z"/>`,
  pause: `<path d="M5 3.5v9M11 3.5v9"/>`,
  check: `<path d="m3 8.5 3.25 3.25L13 5"/>`,
  external: `<path d="M9.5 2.5h4v4M13.5 2.5 7.5 8.5M12 9.5v3.25a.75.75 0 0 1-.75.75h-8a.75.75 0 0 1-.75-.75v-8a.75.75 0 0 1 .75-.75H6.5"/>`,
  link:
    `<path d="M6.75 9.25a3 3 0 0 0 4.24 0l2-2a3 3 0 0 0-4.24-4.24l-.75.75"/>`
    + `<path d="M9.25 6.75a3 3 0 0 0-4.24 0l-2 2a3 3 0 0 0 4.24 4.24l.75-.75"/>`,
  chevron: `<path d="m6 3.5 4.5 4.5L6 12.5"/>`,
  arrow: `<path d="M2.5 8h10.5M9.5 4.5 13 8l-3.5 3.5"/>`,
  warn: `<path d="M8 2.25 14.5 13.5h-13Z"/><path d="M8 6.5v3.25M8 11.6v.15"/>`,
  bend: `<path d="M2.5 3.5h6.25a3.5 3.5 0 0 1 3.5 3.5v6.5M9 10.5l3.25 3.25 3.25-3.25"/>`,
  fit: `<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>`,
  target: `<circle cx="8" cy="8" r="4.5"/><path d="M8 1.5v2.5M8 12v2.5M1.5 8H4M12 8h2.5"/>`,
  undo: `<path d="M5.5 3 2.5 6l3 3"/><path d="M2.5 6h6.75a4 4 0 0 1 0 8H6"/>`,
  base: `<path d="M2.5 7.25 8 2.75l5.5 4.5v6.25h-11Z"/><path d="M6.25 13.5v-4h3.5v4"/>`,
  sliders:
    `<path d="M2.5 4.5h6M12 4.5h1.5M2.5 11.5H4M7.5 11.5h6"/><circle cx="10.25" cy="4.5" r="1.75"/>`
    + `<circle cx="5.75" cy="11.5" r="1.75"/>`,
  help: `<circle cx="8" cy="8" r="6"/><path d="M6.25 6.25a1.85 1.85 0 1 1 2.6 1.7c-.5.22-.85.62-.85 1.17v.38M8 11.6v.15"/>`,
  route:
    `<circle cx="3.75" cy="12.25" r="1.75"/><circle cx="12.25" cy="3.75" r="1.75"/>`
    + `<path d="M5.5 12.25h4.75a2.25 2.25 0 0 0 0-4.5h-4.5a2.25 2.25 0 0 1 0-4.5h4.75"/>`,
  list:
    `<path d="M5.5 4h8M5.5 8h8M5.5 12h8"/><circle cx="2.5" cy="4" r=".6" fill="currentColor"/>`
    + `<circle cx="2.5" cy="8" r=".6" fill="currentColor"/><circle cx="2.5" cy="12" r=".6" fill="currentColor"/>`,
};

export type IconName = keyof typeof P;

const STROKE = `fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"`;

export function icon(name: IconName, size = 16, cls = ""): string {
  const attributes = `class="ic${cls ? " " + cls : ""}" width="${size}" height="${size}" viewBox="0 0 16 16"`;
  return `<svg ${attributes} ${STROKE} aria-hidden="true" focusable="false">${P[name]}</svg>`;
}
