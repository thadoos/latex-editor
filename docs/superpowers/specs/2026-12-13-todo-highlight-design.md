# TODO comment highlighting

## Intent

Make `% TODO` comments stand out from ordinary comments in the editor.

## Behaviour

- A comment is highlighted when its text starts with `TODO` or `FIXME` (uppercase, whole word). Extra `%` signs and spaces before the word are allowed: `%% TODO`, `%TODO:`.
- The highlight runs from the `%` to the end of that line. Following comment lines are not included.
- Trailing comments count (`Some text. % TODO`), including directly after a number (`5% TODO`).
- An escaped `\%` does not start a comment. `\\% TODO` does.
- Style: `--warning` text on a light `--warning` tint, following the light and dark theme.

## Non-goals

Diff view, sidebar or project-wide TODO list, settings toggle, custom keywords.

## Known limit

A `%` inside `verbatim`, `\verb` or `\url` is treated as a comment, as the current highlighter already does.

## Approaches

| Approach                                                     | Trade-off                                                                                                |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| **View plugin over visible lines (chosen)**                  | Cost does not grow with file size. The line matcher is a pure function, so it is testable without a DOM. |
| State field over the whole document, like `conflict-view.ts` | Testable through editor state, but rescans the whole file on every keystroke.                            |
| New token from the `stex` tokenizer                          | Requires wrapping the legacy mode and inherits its `5%` quirk.                                           |

## Shape

- New `src/shared/latex-comment.ts`: finds where a line's comment starts.
- New `src/renderer/src/editor/todo-highlight.ts`: the TODO matcher, the view plugin and its theme.
- Registered in `latexExtensions()` in `latex-extensions.ts`.
- The style must override the comment colour set by syntax highlighting.
- Tests in `todo-highlight.test.ts` cover the matcher cases above.
