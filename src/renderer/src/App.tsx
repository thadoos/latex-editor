export function App() {
  return (
    <main className="workspace" data-platform={window.latexApp.platform}>
      <section className="pane">Editor</section>
      <section className="pane">Preview</section>
    </main>
  );
}
