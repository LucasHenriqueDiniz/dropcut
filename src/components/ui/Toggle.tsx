type ToggleProps = {
  /** What it turns on, for people who hear the screen instead of seeing it. */
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
};

export function Toggle({ label, checked, onChange }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`h-7 w-12 shrink-0 rounded-full p-1 transition ${checked ? 'bg-blue-500' : 'bg-slate-700'}`}
    >
      <span className={`block h-5 w-5 rounded-full bg-white transition ${checked ? 'translate-x-5' : ''}`} />
    </button>
  );
}
