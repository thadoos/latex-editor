export function domHoverRef(onEnter: () => void, onLeave: () => void) {
  return (element: HTMLElement | null) => {
    if (element === null) {
      return undefined;
    }
    element.addEventListener("pointerenter", onEnter);
    element.addEventListener("pointerleave", onLeave);
    return () => {
      element.removeEventListener("pointerenter", onEnter);
      element.removeEventListener("pointerleave", onLeave);
    };
  };
}
