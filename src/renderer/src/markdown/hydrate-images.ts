import { isImage } from "../../../shared/file-types";
import { resolveLink } from "./links";

function showError(image: HTMLImageElement): void {
  const fallback = document.createElement("span");
  fallback.className = "md-image-error";
  fallback.textContent = image.alt === "" ? "Image unavailable" : image.alt;
  image.replaceWith(fallback);
}

export function hydrateImages(
  root: HTMLElement,
  fromPath: string,
  load: (path: string) => Promise<string>,
  onLayout: () => void = () => undefined,
): void {
  for (const image of root.querySelectorAll<HTMLImageElement>("img[data-src]")) {
    const fail = () => {
      showError(image);
      onLayout();
    };
    const target = resolveLink(fromPath, image.dataset.src ?? "");
    if (target.kind !== "file" || !isImage(target.path)) {
      fail();
      continue;
    }
    image.addEventListener("load", onLayout);
    image.addEventListener("error", fail);
    load(target.path).then((url) => {
      image.src = url;
    }, fail);
  }
}
