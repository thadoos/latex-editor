export interface ProjectTemplate {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly files: Readonly<Record<string, string>>;
}

const GITIGNORE = ".latexapp-build/\n.DS_Store\n";

const REFERENCES = `@book{knuth1984,
  author    = {Donald E. Knuth},
  title     = {The {\\TeX}book},
  publisher = {Addison-Wesley},
  year      = {1984}
}

@article{lamport1986,
  author  = {Leslie Lamport},
  title   = {{\\LaTeX}: A Document Preparation System},
  journal = {Addison-Wesley},
  year    = {1986}
}
`;

export const PROJECT_TEMPLATES: readonly ProjectTemplate[] = [
  {
    id: "article",
    name: "Article",
    description: "A short paper with sections, maths and a BibTeX bibliography.",
    files: {
      ".gitignore": GITIGNORE,
      "references.bib": REFERENCES,
      "main.tex": `\\documentclass[11pt]{article}
\\usepackage[margin=1in]{geometry}
\\usepackage{amsmath, amssymb}
\\usepackage{graphicx}
\\usepackage{hyperref}

\\title{Untitled Article}
\\author{Your Name}
\\date{\\today}

\\begin{document}
\\maketitle

\\begin{abstract}
One paragraph that says what this article is about.
\\end{abstract}

\\section{Introduction}\\label{sec:intro}
Start writing here. Cite sources like this~\\cite{knuth1984}.

\\section{Method}
Equations are numbered automatically:
\\begin{equation}\\label{eq:euler}
  e^{i\\pi} + 1 = 0
\\end{equation}
Refer back to Equation~\\eqref{eq:euler} and Section~\\ref{sec:intro}.

\\bibliographystyle{plain}
\\bibliography{references}

\\end{document}
`,
    },
  },
  {
    id: "report",
    name: "Report",
    description: "A longer document with chapters kept in separate files.",
    files: {
      ".gitignore": GITIGNORE,
      "references.bib": REFERENCES,
      "main.tex": `\\documentclass[11pt]{report}
\\usepackage{amsmath, amssymb}
\\usepackage{graphicx}
\\usepackage{hyperref}

\\title{Untitled Report}
\\author{Your Name}

\\begin{document}
\\maketitle
\\tableofcontents

\\include{chapters/introduction}
\\include{chapters/conclusion}

\\bibliographystyle{plain}
\\bibliography{references}

\\end{document}
`,
      "chapters/introduction.tex": `\\chapter{Introduction}\\label{ch:intro}
Each chapter lives in its own file under \\texttt{chapters/}.
`,
      "chapters/conclusion.tex": `\\chapter{Conclusion}
Summarise what Chapter~\\ref{ch:intro} set out to do~\\cite{lamport1986}.
`,
    },
  },
  {
    id: "presentation",
    name: "Presentation",
    description: "Beamer slides with a title page and a few frames.",
    files: {
      ".gitignore": GITIGNORE,
      "main.tex": `\\documentclass{beamer}
\\usetheme{default}
\\setbeamertemplate{navigation symbols}{}

\\title{Untitled Talk}
\\author{Your Name}
\\date{\\today}

\\begin{document}

\\begin{frame}
  \\titlepage
\\end{frame}

\\begin{frame}{Outline}
  \\begin{itemize}
    \\item First point
    \\item Second point
  \\end{itemize}
\\end{frame}

\\begin{frame}{An equation}
  \\[ \\int_0^1 x^2 \\, dx = \\frac{1}{3} \\]
\\end{frame}

\\end{document}
`,
    },
  },
  {
    id: "blank",
    name: "Blank",
    description: "One empty document.",
    files: {
      ".gitignore": GITIGNORE,
      "main.tex": `\\documentclass{article}

\\begin{document}

\\end{document}
`,
    },
  },
];
