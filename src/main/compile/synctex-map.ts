import { setImmediate as nextTurn } from "node:timers/promises";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import type { SyncAnchor, SyncMap } from "../../shared/api";
import { toProjectFile } from "./synctex";

const decompress = promisify(gunzip);

const RECORD = /^([[(xkg$vhr])(\d+),(\d+)(?:,-?\d+)?:-?\d+,(-?\d+|=)/;
const INPUT = /^Input:(\d+):(.+)$/;
const PAGE = /^\{(\d+)/;
const SETTING = /^(Magnification|Unit|Y Offset):(-?[\d.]+)/;
const SCALED_POINTS_PER_BIG_POINT = (65536 * 72.27) / 72;
const PAGES_PER_TURN = 50;

interface Point {
  readonly tag: number;
  readonly line: number;
  readonly page: number;
  readonly v: number;
}

interface Box {
  readonly tag: number;
  readonly line: number;
  readonly points: Point[];
}

interface Position {
  readonly page: number;
  readonly v: number;
}

type LinePositions = Map<number, Position>;

interface Parsed {
  readonly inputs: ReadonlyMap<number, string>;
  readonly tags: ReadonlyMap<number, LinePositions>;
  readonly toBigPoints: (v: number) => number;
}

function withoutBoxStamps({ tag, line, points }: Box): readonly Point[] {
  const sameTag = points.filter((point) => point.tag === tag);
  return sameTag.some((point) => point.line !== line)
    ? points.filter((point) => point.tag !== tag || point.line !== line)
    : points;
}

function isEarlier(a: Position, b: Position): boolean {
  return a.page < b.page || (a.page === b.page && a.v < b.v);
}

function keepEarliest(lines: LinePositions, line: number, position: Position): void {
  const current = lines.get(line);
  if (line >= 1 && (current === undefined || isEarlier(position, current))) {
    lines.set(line, position);
  }
}

function linesOf<Key>(files: Map<Key, LinePositions>, key: Key): LinePositions {
  const lines = files.get(key) ?? new Map<number, Position>();
  files.set(key, lines);
  return lines;
}

async function parseSyncTex(text: string): Promise<Parsed> {
  const inputs = new Map<number, string>();
  const settings = { Magnification: 1000, Unit: 1, "Y Offset": 0 };
  const tags = new Map<number, LinePositions>();
  const keep = (point: Point) => {
    keepEarliest(linesOf(tags, point.tag), point.line, point);
  };
  const boxes: Box[] = [];
  let page = 0;
  let previousV = 0;

  for (const row of text.split(/\r?\n/)) {
    if (row.startsWith("Postamble:")) {
      break;
    }
    const record = RECORD.exec(row);
    if (record !== null) {
      const [, type, tag, line, v] = record;
      previousV = v === "=" ? previousV : Number(v);
      const point = { tag: Number(tag), line: Number(line), page, v: previousV };
      if (type === "(") {
        boxes.push({ tag: point.tag, line: point.line, points: [] });
      } else if (type !== "[") {
        const box = boxes.at(-1);
        if (box === undefined) {
          keep(point);
        } else {
          box.points.push(point);
        }
      }
      continue;
    }
    if (row === ")") {
      const box = boxes.pop();
      if (box !== undefined) {
        withoutBoxStamps(box).forEach(keep);
      }
      continue;
    }
    const input = INPUT.exec(row);
    if (input !== null) {
      inputs.set(Number(input[1]), input[2] ?? "");
      continue;
    }
    const opened = PAGE.exec(row);
    if (opened !== null) {
      page = Number(opened[1]);
      if (page % PAGES_PER_TURN === 0) {
        await nextTurn();
      }
      continue;
    }
    const setting = SETTING.exec(row);
    if (setting !== null) {
      settings[setting[1] as keyof typeof settings] = Number(setting[2]);
    }
  }

  const toBigPoints = (v: number) =>
    ((v * settings.Unit + settings["Y Offset"]) * settings.Magnification) /
    1000 /
    SCALED_POINTS_PER_BIG_POINT;
  return { inputs, tags, toBigPoints };
}

async function readSyncMap(root: string, gzipped: Uint8Array): Promise<SyncMap | null> {
  const text = (await decompress(gzipped)).toString("utf8");
  const { inputs, tags, toBigPoints } = await parseSyncTex(text);

  const files = new Map<string, LinePositions>();
  for (const [tag, lines] of tags) {
    const input = inputs.get(tag);
    const file = input === undefined ? null : await toProjectFile(root, input);
    if (file !== null) {
      const merged = linesOf(files, file);
      lines.forEach((position, line) => {
        keepEarliest(merged, line, position);
      });
    }
  }

  const entries = [...files].filter(([, lines]) => lines.size > 0);
  if (entries.length === 0) {
    return null;
  }
  return Object.fromEntries(
    entries.map(([file, lines]) => [
      file,
      [...lines]
        .sort(([a], [b]) => a - b)
        .map(([line, { page, v }]): SyncAnchor => ({ line, page, y: toBigPoints(v) })),
    ]),
  );
}

export function buildSyncMap(root: string, gzipped: Uint8Array): Promise<SyncMap | null> {
  return readSyncMap(root, gzipped).catch(() => null);
}
