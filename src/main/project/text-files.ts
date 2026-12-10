import { randomBytes } from "node:crypto";
import { chmod, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { temporarySaveFileName } from "./ignore";

export type TextEncodingName = "utf-8" | "latin1";
export type LineEnding = "\n" | "\r\n";

export interface TextFormat {
  readonly encoding: TextEncodingName;
  readonly bom: boolean;
  readonly lineEnding: LineEnding;
}

export interface DecodedText {
  readonly text: string;
  readonly format: TextFormat;
}

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const strictUtf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export function decodeText(bytes: Uint8Array): DecodedText {
  const buffer = Buffer.from(bytes);
  const bom = buffer.subarray(0, 3).equals(UTF8_BOM);
  const body = bom ? buffer.subarray(3) : buffer;
  let raw: string;
  let encoding: TextEncodingName;
  try {
    raw = strictUtf8.decode(body);
    encoding = "utf-8";
  } catch {
    raw = body.toString("latin1");
    encoding = "latin1";
  }
  const lineEnding: LineEnding = raw.includes("\r\n") ? "\r\n" : "\n";
  return { text: raw.replace(/\r\n/g, "\n"), format: { encoding, bom, lineEnding } };
}

export function encodeText(text: string, format: TextFormat): Buffer {
  const withLineEndings = format.lineEnding === "\r\n" ? text.replace(/\r?\n/g, "\r\n") : text;
  const fitsLatin1 = format.encoding === "latin1" && !/[\u0100-\uffff]/.test(withLineEndings);
  const body = Buffer.from(withLineEndings, fitsLatin1 ? "latin1" : "utf8");
  return format.bom ? Buffer.concat([UTF8_BOM, body]) : body;
}

export const DEFAULT_TEXT_FORMAT: TextFormat = { encoding: "utf-8", bom: false, lineEnding: "\n" };

export async function readTextFile(path: string): Promise<DecodedText> {
  return decodeText(await readFile(path));
}

async function existingMode(path: string): Promise<number | null> {
  try {
    return (await stat(path)).mode & 0o7777;
  } catch {
    return null;
  }
}

export async function writeFileAtomic(path: string, bytes: Uint8Array): Promise<void> {
  const temporary = join(
    dirname(path),
    temporarySaveFileName(basename(path), randomBytes(6).toString("hex")),
  );
  const mode = await existingMode(path);
  try {
    await writeFile(temporary, bytes);
    if (mode !== null) {
      await chmod(temporary, mode);
    }
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}
