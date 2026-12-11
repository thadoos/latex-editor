import { useEffect, useRef, useState, type KeyboardEvent } from "react";

interface RemoteFormProps {
  readonly defaultName: string;
  readonly onSubmit: (name: string, url: string) => Promise<string | null>;
  readonly onCancel: () => void;
}

export function RemoteForm({ defaultName, onSubmit, onCancel }: RemoteFormProps) {
  const [name, setName] = useState(defaultName);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (defaultName === "" ? nameRef : urlRef).current?.focus();
  }, [defaultName]);

  const submit = async () => {
    if (pending) return;
    const trimmedName = name.trim();
    const trimmedUrl = url.trim();
    if (trimmedName === "") {
      setError("Enter a remote name");
      nameRef.current?.focus();
      return;
    }
    if (trimmedUrl === "") {
      setError("Enter a remote URL");
      urlRef.current?.focus();
      return;
    }
    setPending(true);
    const failure = await onSubmit(trimmedName, trimmedUrl);
    setPending(false);
    if (failure !== null) setError(failure);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>, next: (() => void) | null) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (next === null) void submit();
      else next();
    }
  };

  return (
    <form
      className="branch-form"
      aria-label="Add remote"
      onSubmit={(event) => {
        event.preventDefault();
      }}
    >
      <input
        ref={nameRef}
        className="branch-form__input"
        placeholder="Name (for example origin)"
        aria-label="Remote name"
        spellCheck={false}
        autoComplete="off"
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          onKeyDown(event, () => urlRef.current?.focus());
        }}
      />
      <input
        ref={urlRef}
        className="branch-form__input"
        placeholder="URL (https://… or git@…)"
        aria-label="Remote URL"
        spellCheck={false}
        autoComplete="off"
        value={url}
        onChange={(event) => {
          setUrl(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          onKeyDown(event, null);
        }}
      />
      {error !== null && (
        <p className="branch-form__error" role="alert">
          {error}
        </p>
      )}
      <div className="branch-form__actions">
        <button type="button" className="button branch-form__button" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="button button--primary branch-form__button"
          disabled={pending}
          onClick={() => {
            void submit();
          }}
        >
          Add remote
        </button>
      </div>
    </form>
  );
}
