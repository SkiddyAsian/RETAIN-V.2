import { useEffect, useId, useState } from "react";
import { cn } from "../lib/cn";

export function InlineDisposition({
  value,
  options,
  label,
  disabled = false,
  display,
  className,
  onSave,
}: {
  value: string;
  options: string[];
  label: string;
  disabled?: boolean;
  display?: string;
  className?: string;
  onSave: (next: string) => Promise<void>;
}) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const shown = display || value;

  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), 1800);
    return () => window.clearTimeout(timer);
  }, [saved]);

  async function choose(next: string) {
    if (next === value) {
      setEditing(false);
      return;
    }
    setPending(true);
    setError("");
    try {
      await onSave(next);
      setEditing(false);
      setSaved(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  if (disabled) {
    return <span className={cn("inline-flex items-center rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-muted", className)}>{shown}</span>;
  }

  return (
    <span
      className={cn("inline-flex max-w-full flex-col items-start gap-1", className)}
      data-testid="inline-disposition"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {editing ? (
        <select
          id={id}
          className="v2-select !py-1 !text-xs font-semibold"
          aria-label={label}
          autoFocus
          disabled={pending}
          value={value}
          onChange={(event) => void choose(event.target.value)}
          onBlur={() => { if (!pending) setEditing(false); }}
        >
          {options.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      ) : (
        <button
          type="button"
          className="v2-tap inline-flex items-center rounded-full border border-line bg-transparent px-2.5 py-1 text-xs font-semibold text-ink hover:border-[#D4AF37] hover:text-[#D4AF37] group-hover:border-[#D4AF37]"
          aria-label={`${label}: ${shown}. Tap to edit.`}
          onClick={() => setEditing(true)}
        >
          {shown}
        </button>
      )}
      {saved ? <span className="text-[11px] text-[#D4AF37]" role="status">Saved</span> : null}
      {error ? <span className="text-[11px] text-danger" role="alert">{error}</span> : null}
    </span>
  );
}
