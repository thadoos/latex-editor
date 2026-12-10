export interface RankedFile {
  readonly path: string;
  readonly positions: readonly number[];
}

const NAME_BONUS = 100;
const ADJACENT_BONUS = 10;
const WORD_START_BONUS = 5;

function subsequenceFrom(haystack: string, needle: string, from: number): number[] | null {
  const positions: number[] = [];
  let index = from;
  for (const character of needle) {
    const found = haystack.indexOf(character, index);
    if (found === -1) {
      return null;
    }
    positions.push(found);
    index = found + 1;
  }
  return positions;
}

function bestPositions(haystack: string, needle: string): number[] | null {
  const nameStart = haystack.lastIndexOf("/") + 1;
  for (const from of [nameStart, 0]) {
    const contiguous = haystack.indexOf(needle, from);
    if (contiguous !== -1) {
      return Array.from({ length: needle.length }, (_, offset) => contiguous + offset);
    }
    const scattered = subsequenceFrom(haystack, needle, from);
    if (scattered !== null) {
      return scattered;
    }
  }
  return null;
}

function scoreOf(path: string, positions: readonly number[]): number {
  const nameStart = path.lastIndexOf("/") + 1;
  let score = (positions[0] ?? 0) >= nameStart ? NAME_BONUS : 0;
  positions.forEach((position, index) => {
    if (index > 0 && positions[index - 1] === position - 1) {
      score += ADJACENT_BONUS;
    }
    if (position === 0 || /[/\-_. ]/.test(path.charAt(position - 1))) {
      score += WORD_START_BONUS;
    }
  });
  return score - path.length / 100;
}

export function rankFiles(paths: readonly string[], query: string): RankedFile[] {
  const needle = query.toLowerCase().replaceAll(" ", "");
  if (needle === "") {
    return paths.map((path) => ({ path, positions: [] }));
  }
  return paths
    .flatMap((path) => {
      const positions = bestPositions(path.toLowerCase(), needle);
      return positions === null ? [] : [{ path, positions, score: scoreOf(path, positions) }];
    })
    .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
    .map(({ path, positions }) => ({ path, positions }));
}
