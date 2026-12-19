import type { HistoryColumns } from "@grid/shared";
import type { Board } from "../canvas/board";

const MS_PER_PLACEMENT = 50;
const MIN_DURATION_MS = 3_000;
const MAX_DURATION_MS = 30_000;
const SPEEDS = [1, 2, 4, 8];

export interface PlayerState {
  applied: number;
  count: number;
  playing: boolean;
  speed: number;
}

export class TimelapsePlayer {
  private applied = 0;
  private position = 0;
  private frame = 0;
  private lastTick = 0;
  private speedIndex = 0;
  private readonly durationMs: number;
  private readonly blank: Uint8Array;

  constructor(
    private readonly board: Board,
    private readonly history: HistoryColumns,
    private readonly onChange: (state: PlayerState) => void,
  ) {
    this.durationMs = Math.min(Math.max(history.count * MS_PER_PLACEMENT, MIN_DURATION_MS), MAX_DURATION_MS);
    this.blank = new Uint8Array(board.width * board.height);
  }

  get state(): PlayerState {
    return {
      applied: this.applied,
      count: this.history.count,
      playing: this.frame !== 0,
      speed: SPEEDS[this.speedIndex]!,
    };
  }

  play() {
    if (this.frame) return;
    if (this.applied >= this.history.count) this.seek(0);
    this.lastTick = performance.now();
    this.frame = requestAnimationFrame(this.tick);
    this.onChange(this.state);
  }

  pause() {
    this.stop();
    this.onChange(this.state);
  }

  toggle() {
    if (this.frame) this.pause();
    else this.play();
  }

  cycleSpeed() {
    this.speedIndex = (this.speedIndex + 1) % SPEEDS.length;
    this.onChange(this.state);
  }

  seek(index: number) {
    this.position = Math.min(Math.max(Math.round(index), 0), this.history.count);
    this.applyUntil(this.position);
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  timestampAt(applied: number): number | null {
    return applied > 0 ? this.history.ts[applied - 1]! * 1000 : null;
  }

  private tick = (now: number) => {
    const perMs = (this.history.count / this.durationMs) * SPEEDS[this.speedIndex]!;
    const elapsed = Math.max(0, now - this.lastTick);
    this.position = Math.min(this.position + elapsed * perMs, this.history.count);
    this.lastTick = now;
    const done = this.position >= this.history.count;
    this.frame = done ? 0 : requestAnimationFrame(this.tick);
    this.applyUntil(Math.floor(this.position));
  };

  private applyUntil(index: number) {
    const { xs, ys, cs, count } = this.history;
    const target = Math.min(Math.max(index, 0), count);
    if (target < this.applied) {
      this.board.load(this.blank);
      this.applied = 0;
    }
    for (let i = this.applied; i < target; i++) this.board.set(xs[i]!, ys[i]!, cs[i]!);
    this.applied = target;
    this.onChange(this.state);
  }
}
