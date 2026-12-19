import type { HistoryColumns } from "@grid/shared";
import { Board } from "../canvas/board";
import type { View } from "../canvas/view";
import { fetchHistory } from "../net/api";
import { formatTimestamp } from "../ui/format";
import * as hud from "../ui/hud";
import { TimelapsePlayer, type PlayerState } from "./player";

export class TimelapseMode {
  private player: TimelapsePlayer | null = null;
  private session = 0;
  private open = false;

  constructor(
    private readonly view: View,
    private readonly liveBoard: Board,
  ) {
    hud.bindTimelapseControls({
      toggle: () => this.toggle(),
      seek: (index) => {
        this.player?.stop();
        this.player?.seek(index);
      },
      cycleSpeed: () => this.player?.cycleSpeed(),
      close: () => this.close(),
    });
  }

  get active(): boolean {
    return this.open;
  }

  async start() {
    if (this.open) return;
    this.open = true;
    const session = ++this.session;
    this.view.setSelectable(false);
    hud.showTimelapse(true);
    hud.setTimelapseLoading(0);

    let history: HistoryColumns;
    try {
      history = await fetchHistory((fraction) => {
        if (session === this.session) hud.setTimelapseLoading(fraction);
      });
    } catch {
      if (session !== this.session) return;
      this.close();
      hud.toast("Couldn't load the timelapse. Try again.");
      return;
    }
    if (session !== this.session) return;
    if (history.count === 0) {
      this.close();
      hud.toast("Nothing to replay yet.");
      return;
    }

    const { width, height, palette } = this.liveBoard;
    const board = new Board(width, height, palette);
    this.view.setBoard(board);
    this.player = new TimelapsePlayer(board, history, (state) => this.render(state));
    this.player.play();
  }

  toggle() {
    this.player?.toggle();
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.session++;
    this.player?.stop();
    this.player = null;
    this.view.setBoard(this.liveBoard);
    this.view.setSelectable(true);
    hud.showTimelapse(false);
  }

  private render(state: PlayerState) {
    const timestamp = this.player?.timestampAt(state.applied) ?? null;
    hud.setTimelapseState({
      ...state,
      label: timestamp === null ? "Start" : formatTimestamp(timestamp),
    });
    this.view.invalidate();
  }
}
