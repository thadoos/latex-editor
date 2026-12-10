import type { ReactNode } from "react";

interface SettingRowProps {
  readonly label: string;
  readonly hint: ReactNode;
  readonly control?: ReactNode;
  readonly children?: ReactNode;
}

export function SettingRow({ label, hint, control, children }: SettingRowProps) {
  return (
    <div className="setting-row">
      <div className="setting-row__line">
        <div className="setting-row__text">
          <span className="setting-row__label">{label}</span>
          <span className="setting-row__hint">{hint}</span>
        </div>
        {control}
      </div>
      {children}
    </div>
  );
}
