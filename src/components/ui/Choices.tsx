import { useRef, type KeyboardEvent, type ReactNode } from 'react';

export type Choice<T extends string> = {
  value: T;
  content: ReactNode;
  /** What a screen reader says, when the content is not enough. */
  name?: string;
};

type Props<T extends string> = {
  label: string;
  value: T;
  choices: Choice<T>[];
  onChange: (value: T) => void;
  className: string;
  children?: ReactNode;
};

/** One of a few, all in sight. Tab reaches the chosen one and the arrows change it. */
export function Choices<T extends string>({ label, value, choices, onChange, className, children }: Props<T>) {
  const group = useRef<HTMLDivElement>(null);
  const chosen = choices.findIndex((choice) => choice.value === value);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = { ArrowRight: chosen + 1, ArrowDown: chosen + 1, ArrowLeft: chosen - 1, ArrowUp: chosen - 1, Home: 0, End: choices.length - 1 };
    const step = steps[event.key];
    if (step === undefined || choices.length === 0 || (event.target as HTMLElement).getAttribute('role') !== 'radio') return;
    event.preventDefault();
    const next = (step + choices.length) % choices.length;
    onChange(choices[next].value);
    group.current?.querySelectorAll<HTMLElement>('[role=radio]')[next]?.focus();
  };

  return (
    <div ref={group} role="radiogroup" aria-label={label} className={className} onKeyDown={handleKeyDown}>
      {choices.map((choice, index) => (
        <button
          key={choice.value}
          type="button"
          role="radio"
          aria-label={choice.name}
          aria-checked={index === chosen}
          tabIndex={index === Math.max(chosen, 0) ? 0 : -1}
          onClick={() => onChange(choice.value)}
        >
          {choice.content}
        </button>
      ))}
      {children}
    </div>
  );
}
