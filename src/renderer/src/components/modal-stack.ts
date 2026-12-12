export interface ModalStack {
  readonly push: (id: symbol) => void;
  readonly remove: (id: symbol) => void;
  readonly isTop: (id: symbol) => boolean;
}

export function createModalStack(): ModalStack {
  let ids: readonly symbol[] = [];
  return {
    push: (id) => {
      ids = [...ids.filter((existing) => existing !== id), id];
    },
    remove: (id) => {
      ids = ids.filter((existing) => existing !== id);
    },
    isTop: (id) => ids[ids.length - 1] === id,
  };
}

export const modalStack = createModalStack();
