import type { ServerMessage } from "@grid/shared";
import { Board } from "./canvas/board";
import { View } from "./canvas/view";
import { Connection } from "./net/connection";
import { TimelapseMode } from "./timelapse/mode";
import { formatDuration, rejectionText } from "./ui/format";
import { HumanCheck } from "./ui/human-check";
import * as hud from "./ui/hud";
import { bindKeyboard } from "./ui/keyboard";
import { cameraFromHash, linkFor, replaceHash } from "./ui/permalink";
import { PixelInfoPanel } from "./ui/pixel-info";

const HASH_UPDATE_DELAY_MS = 300;

interface PendingPlacement {
  x: number;
  y: number;
  c: number;
  previous: number;
}

export function startApp(canvas: HTMLCanvasElement) {
  let board: Board | null = null;
  let view: View | null = null;
  let connected = false;
  let color: number | null = null;
  let cooldownUntil = 0;
  let cooldownTimer = 0;
  let inFlight: PendingPlacement | null = null;
  let siteKey: string | null = null;
  let verified = false;
  let verifying = false;
  let timelapse: TimelapseMode | null = null;
  let pixelInfo: PixelInfoPanel | null = null;
  let hashTimer = 0;

  const humanCheck = new HumanCheck(hud.humanCheckCard, hud.turnstileSlot, {
    onToken(token) {
      if (!connection.send({ t: "verify", token })) stopVerifying();
    },
    onError(message) {
      stopVerifying();
      hud.toast(message);
    },
  });

  const connection = new Connection({
    onOpen() {
      connected = true;
      hud.setStatus(null);
      refreshButton();
    },
    onClose() {
      connected = false;
      inFlight = null;
      stopVerifying();
      hud.setStatus("Reconnecting…");
      refreshButton();
    },
    onSnapshot(indices) {
      board?.load(indices);
      view?.invalidate();
    },
    onPixels(pixels) {
      if (!board) return;
      for (const p of pixels) {
        board.set(p.x, p.y, p.c);
        pixelInfo?.notePainted(p.x, p.y);
      }
      view?.invalidate();
    },
    onMessage: handleMessage,
  });

  function handleMessage(msg: ServerMessage) {
    switch (msg.t) {
      case "hello":
        siteKey = msg.turnstileSiteKey;
        setup(msg.width, msg.height, msg.palette);
        break;
      case "cooldown":
        startCooldown(msg.remainingMs);
        break;
      case "human":
        verified = msg.verified;
        if (verified) stopVerifying();
        else startVerifying();
        refreshButton();
        break;
      case "verify_result":
        verified = msg.ok;
        stopVerifying();
        if (!msg.ok) hud.toast("Couldn't confirm you're human. Try again.");
        break;
      case "placed":
        inFlight = null;
        startCooldown(msg.cooldownMs);
        break;
      case "rejected":
        undoInFlight();
        if (msg.reason === "cooldown" || msg.reason === "ip_limit") startCooldown(msg.retryMs);
        if (msg.reason === "unverified") {
          verified = false;
          startVerifying();
        }
        hud.toast(rejectionText(msg.reason, msg.retryMs));
        refreshButton();
        break;
      case "online":
        hud.setOnline(msg.count);
        break;
    }
  }

  function setup(width: number, height: number, palette: string[]) {
    if (board) {
      const same = board.width === width && board.height === height && board.palette.join() === palette.join();
      if (!same) location.reload();
      return;
    }
    const live = new Board(width, height, palette);
    board = live;
    pixelInfo = new PixelInfoPanel((p) => live.get(p.x, p.y) !== 0);
    view = new View(
      canvas,
      live,
      {
        onSelect(p) {
          hud.setCoords(p);
          pixelInfo?.show(p);
          if (p) startVerifying();
          refreshButton();
        },
        onHover(p) {
          hud.setCoords(p ?? view?.getSelected() ?? null);
        },
        onCameraChange(camera) {
          clearTimeout(hashTimer);
          hashTimer = window.setTimeout(() => replaceHash(camera), HASH_UPDATE_DELAY_MS);
        },
      },
      cameraFromHash(),
    );
    timelapse = new TimelapseMode(view, live);
    hud.renderPalette(palette, (c) => {
      color = c;
      hud.showSelectedColor(c);
      view?.setPreview(palette[c] ?? null);
      refreshButton();
    });
  }

  function share() {
    if (!view) return;
    const camera = view.getCamera();
    const selected = view.getSelected();
    const url = linkFor(selected ? { x: selected.x + 0.5, y: selected.y + 0.5, scale: camera.scale } : camera);
    navigator.clipboard.writeText(url).then(
      () => hud.toast("Link copied."),
      () => hud.toast(url),
    );
  }

  function startVerifying() {
    if (!siteKey || verified || verifying || !connected) return;
    verifying = true;
    void humanCheck.start(siteKey);
    refreshButton();
  }

  function stopVerifying() {
    verifying = false;
    humanCheck.hide();
    refreshButton();
  }

  function place() {
    const target = view?.getSelected() ?? null;
    if (!board || !target || inFlight || !connected || Date.now() < cooldownUntil) return;
    if (!verified) return startVerifying();
    if (color === null) return;
    const c = color;
    if (!connection.send({ t: "place", x: target.x, y: target.y, c })) return;
    inFlight = { x: target.x, y: target.y, c, previous: board.get(target.x, target.y) };
    board.set(target.x, target.y, c);
    view?.invalidate();
    refreshButton();
  }

  function undoInFlight() {
    const f = inFlight;
    inFlight = null;
    if (f && board && board.get(f.x, f.y) === f.c) {
      board.set(f.x, f.y, f.previous);
      view?.invalidate();
    }
  }

  function startCooldown(ms: number) {
    cooldownUntil = Date.now() + ms;
    clearInterval(cooldownTimer);
    if (ms > 0) {
      cooldownTimer = window.setInterval(() => {
        if (Date.now() >= cooldownUntil) clearInterval(cooldownTimer);
        refreshButton();
      }, 250);
    }
    refreshButton();
  }

  function refreshButton() {
    const remaining = cooldownUntil - Date.now();
    if (!connected) return hud.setPlaceButton("Connecting…", false);
    if (inFlight) return hud.setPlaceButton("Placing…", false);
    if (remaining > 0) return hud.setPlaceButton(`Next pixel in ${formatDuration(remaining)}`, false, true);
    if (!view?.getSelected()) return hud.setPlaceButton("Tap a pixel", false);
    if (!verified && !siteKey) return hud.setPlaceButton("Connecting…", false);
    if (!verified && verifying) return hud.setPlaceButton("Checking you're human…", false);
    if (!verified) return hud.setPlaceButton("Retry human check", true);
    if (color === null) return hud.setPlaceButton("Pick a color", false);
    hud.setPlaceButton("Place pixel", true);
  }

  window.addEventListener("hashchange", () => {
    const camera = cameraFromHash();
    if (camera) view?.setCamera(camera);
  });

  bindKeyboard({ view: () => view, place, timelapse: () => (timelapse?.active ? timelapse : null) });
  hud.onPlaceClick(place);
  hud.onShareClick(share);
  hud.onTimelapseClick(() => void timelapse?.start());
  refreshButton();
  connection.connect();
}
