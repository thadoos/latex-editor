import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { PROJECT_TEMPLATES } from "../../shared/templates";
import { resolveProjectPath } from "./paths";

export class TemplateConflictError extends Error {
  override readonly name = "TemplateConflictError";
}

export async function writeTemplate(root: string, templateId: string): Promise<void> {
  const template = PROJECT_TEMPLATES.find((candidate) => candidate.id === templateId);
  if (template === undefined) {
    throw new Error(`Unknown template ${templateId}`);
  }
  for (const [relativePath, content] of Object.entries(template.files)) {
    const target = resolveProjectPath(root, relativePath);
    await mkdir(dirname(target), { recursive: true });
    try {
      await writeFile(target, content, { flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") {
        if (relativePath === ".gitignore") {
          continue;
        }
        throw new TemplateConflictError(
          `${relativePath} already exists in that folder. Choose an empty folder for a new project.`,
        );
      }
      throw error;
    }
  }
}
