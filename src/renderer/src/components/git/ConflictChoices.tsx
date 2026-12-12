import { conflictChoices } from "../../../../shared/conflicts";
import type { GitConflict, GitConflictChoice } from "../../../../shared/git";

const LABELS: Record<GitConflictChoice, string> = {
  ours: "Keep this computer's",
  theirs: "Keep the other",
  delete: "Delete",
};

interface ConflictChoicesProps {
  readonly conflict: GitConflict;
  readonly onChoose: (choice: GitConflictChoice) => void;
  readonly className: string;
  readonly role?: "menuitem";
  readonly disabled?: boolean;
}

export function ConflictChoices({
  conflict,
  onChoose,
  className,
  role,
  disabled = false,
}: ConflictChoicesProps) {
  return conflictChoices(conflict.code).map((choice) => (
    <button
      key={choice}
      type="button"
      role={role}
      className={className}
      disabled={disabled}
      onClick={() => {
        onChoose(choice);
      }}
    >
      {LABELS[choice]}
    </button>
  ));
}
