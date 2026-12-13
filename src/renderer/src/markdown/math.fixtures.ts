export const MATH_CASES = [
  { source: "$x$", math: [{ tex: "x", display: false }] },
  {
    source: "a $x_1$ and $y_2$",
    math: [
      { tex: "x_1", display: false },
      { tex: "y_2", display: false },
    ],
  },
  { source: "costs $5 and $10", math: [] },
  { source: "\\$x$", math: [] },
  { source: "$ x $", math: [] },
  { source: "`$x$`", math: [] },
  { source: "$\\$$", math: [{ tex: "\\$", display: false }] },
  { source: "$$x$$", math: [{ tex: "x", display: true }] },
  { source: "$$\nx\n$$", math: [{ tex: "x", display: true }] },
  { source: "text\n$$\na\n- b\n+ c\n$$", math: [{ tex: "a\n- b\n+ c", display: true }] },
  { source: "$$\nunclosed", math: [] },
  { source: "$$\n\nx\n$$", math: [] },
] as const;
