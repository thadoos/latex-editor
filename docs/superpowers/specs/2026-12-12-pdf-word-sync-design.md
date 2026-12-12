# Jump to the clicked word from the PDF

## Intent

Double-click (or Cmd/Ctrl-click) on a word in the PDF selects that word in the source, like Overleaf.

## Goals

- The word is selected and the editor has focus, so it can be typed over.
- Repeated words are told apart by their neighbours.
- Ligatures, line-break hyphenation and LaTeX markup do not stop a match.

## Non-goals

- Keeping the PDF selection highlighted (not needed, decided by the user).
- Matching generated text (numbers, labels) or math symbols. These keep the line jump.

## Approaches

| Approach                              | Trade-off                                                |
| ------------------------------------- | -------------------------------------------------------- |
| SyncTeX column                        | None recorded by the TeX engines, so not possible.       |
| **Match PDF text in source (chosen)** | Works with any engine. Heuristic, needs a safe fallback. |

## Design

The preview reads the text around the clicked point from the PDF.js text layer and passes it with the coordinates. SyncTeX still picks file and line. A pure matcher searches the lines around it, scores candidates by neighbouring words and returns a range. Without a confident match the cursor goes to the line start, as before.
