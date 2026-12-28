// Szerokość napisów grafu, mierzona tymi samymi krojami co w graph.css.
let context: CanvasRenderingContext2D | null = null;

function measure(text: string, font: string): number {
  context ??= document.createElement("canvas").getContext("2d")!;
  context.font = font;
  return context.measureText(text).width;
}

/** Nazwa przedmiotu (.n text, .n.root text): Archivo, zwykła szerokość. */
export const nameWidth = (name: string, isItem: boolean): number =>
  Math.ceil(measure(name, isItem ? "800 14px Archivo, sans-serif" : "500 13px Archivo, sans-serif"));

/** Podpis .ghd: 10 px, wersaliki, odstęp .1em między literami. */
export const captionWidth = (caption: string): number =>
  Math.ceil(measure(caption.toUpperCase(), "650 10px Archivo, sans-serif") + caption.length);
