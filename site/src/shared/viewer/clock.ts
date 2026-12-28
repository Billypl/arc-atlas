// Czas ruchomych maszyn: biegnie tylko wtedy, gdy widać podgląd.

/** Najdłuższa klatka w ms: po powrocie do karty ruch nie skacze. */
const MAX_FRAME = 100;

export class Clock {
  time = 0;
  /** ile sekund ruchu mija w sekundzie; 0: stoi */
  private rate = 0;
  private isTicking = false;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly onTick: () => void) {}

  run(rate: number): void {
    this.rate = rate;
    if (!rate || this.isTicking) return;
    this.isTicking = true;
    let before = performance.now();
    const tick = (now: number): void => {
      if (!this.rate || !this.canvas.isConnected) {
        this.isTicking = false;
        return;
      }
      if (this.isOnScreen()) {
        this.time += Math.min(now - before, MAX_FRAME) / 1000 * this.rate;
        this.onTick();
      }
      before = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  reset(): void {
    this.rate = 0;
    this.time = 0;
  }

  private isOnScreen(): boolean {
    const { top, bottom } = this.canvas.getBoundingClientRect();
    return bottom > 0 && top < innerHeight;
  }
}
