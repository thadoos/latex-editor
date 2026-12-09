import { useWorkspaceSnapshot } from "../workspace/workspace-context";

export function TexSetup() {
  const { tex } = useWorkspaceSnapshot();
  if (tex === null || (tex.state !== "missing" && tex.state !== "installing")) {
    return null;
  }
  const progress = tex.progress;
  const percent =
    progress?.fraction === null || progress === null ? null : Math.round(progress.fraction * 100);

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="tex-setup-title">
      <div className="dialog">
        <h1 id="tex-setup-title">Set up TeX</h1>
        {tex.state === "installing" ? (
          <>
            <p>{progress?.message ?? "Starting"}…</p>
            <div className="progress" aria-valuenow={percent ?? undefined} role="progressbar">
              <div
                className={`progress__bar ${percent === null ? "progress__bar--indeterminate" : ""}`}
                style={percent === null ? undefined : { width: `${String(percent)}%` }}
              />
            </div>
            <p className="dialog__hint">
              This downloads about 170 MB once and installs into the app&apos;s data folder. No
              administrator rights are needed.
            </p>
          </>
        ) : (
          <>
            <p>
              No working TeX installation was found. The app can install TinyTeX, a small TeX Live,
              into its own data folder, or use a TeX installation you already have.
            </p>
            {tex.error !== null && <p className="dialog__error">{tex.error}</p>}
            <div className="dialog__actions">
              <button
                type="button"
                className="text-button"
                onClick={() => void window.latexApp.chooseCustomTex()}
              >
                Choose TeX Folder…
              </button>
              {tex.managedInstallSupported && (
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => {
                    window.latexApp.installManagedTex();
                  }}
                >
                  Install TinyTeX
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
