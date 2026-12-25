type Props = {
  label: string;
  /** For screen readers, when the words on the screen need the card around them. */
  name?: string;
  note?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
};

/** The whole line is the switch, words included. */
export function Switch({ label, name = label, note, checked, disabled, onChange }: Props) {
  return (
    <button type="button" role="switch" className="switch" aria-label={name} aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}>
      <span>
        <b>{label}</b>
        {note && <small>{note}</small>}
      </span>
      <i aria-hidden />
    </button>
  );
}
