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

interface Parsed {
  readonly inputs: ReadonlyMap<number, string>;
  readonly points: readonly Point[];
  readonly toBigPoints: (v: number) => number;
}

function withoutBoxStamps({ tag, line, points }: Box): readonly Point[] {
  const sameTag = points.filter((point) => point.tag === tag);
  return sameTag.some((point) => point.line !== line)
    ? points.filter((point) => point.tag !== tag || point.line !== line)
    : points;
}

function parseSyncTex(text: string): Parsed {
  const inputs = new Map<number, string>();
  const settings = { Magnification: 1000, Unit: 1, "Y Offset": 0 };
  const points: Point[] = [];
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
        (boxes.at(-1)?.points ?? points).push(point);
      }
      continue;
    }
    if (row === ")") {
      const box = boxes.pop();
      if (box !== undefined) {
        for (const point of withoutBoxStamps(box)) {
          points.push(point);
        }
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
  return { inputs, points, toBigPoints };
}

function isEarlier(a: SyncAnchor, b: SyncAnchor): boolean {
  return a.page < b.page || (a.page === b.page && a.y < b.y);
}

export async function buildSyncMap(root: string, gzipped: Uint8Array): Promise<SyncMap | null> {
  const text = await decompress(gzipped).then(
    (bytes) => bytes.toString("utf8"),
    () => null,
  );
  if (text === null) {
    return null;
  }
  const { inputs, points, toBigPoints } = parseSyncTex(text);

  const files = new Map<number, string | null>();
  for (const tag of new Set(points.map((point) => point.tag))) {
    const input = inputs.get(tag);
    files.set(tag, input === undefined ? null : await toProjectFile(root, input));
  }

  const earliest = new Map<string, Map<number, SyncAnchor>>();
  for (const point of points) {
    const file = files.get(point.tag);
    if (file === undefined || file === null || point.line < 1) {
      continue;
    }
    const lines = earliest.get(file) ?? new Map<number, SyncAnchor>();
    earliest.set(file, lines);
    const anchor = { line: point.line, page: point.page, y: toBigPoints(point.v) };
    const current = lines.get(point.line);
    if (current === undefined || isEarlier(anchor, current)) {
      lines.set(point.line, anchor);
    }
  }

  if (earliest.size === 0) {
    return null;
  }
  return Object.fromEntries(
    [...earliest].map(([file, lines]) => [
      file,
      [...lines.values()].sort((a, b) => a.line - b.line),
    ]),
  );
}
