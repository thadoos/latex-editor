export interface FindCount {
  readonly current: number;
  readonly total: number;
  readonly capped: boolean;
}

export const NO_MATCHES: FindCount = { current: 0, total: 0, capped: false };
