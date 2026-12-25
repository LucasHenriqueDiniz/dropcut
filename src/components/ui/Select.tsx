import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { optionAfterKey, optionStartingWith } from '../../lib/listKeys';

type SelectOption<T extends string | number> = {
  value: T;
  label: string;
  description?: string;
  icon?: LucideIcon;
};

type SelectProps<T extends string | number> = {
  /** What is being picked, for people who hear the screen instead of seeing it. */
  label: string;
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  className?: string;
};

/** How long a pause starts a new word when typing to find an option. */
const TYPING_PAUSE_MS = 700;

/**
 * The focus never leaves the button: the list only marks which option is
 * active, the way a native select does.
 */
export function Select<T extends string | number>({ label, value, options, onChange, className = '' }: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLDivElement>(null);
  const typedRef = useRef({ text: '', at: 0 });
  const listId = useId();
  const selectedIndex = Math.max(options.findIndex((option) => option.value === value), 0);
  const selected = options.at(selectedIndex);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };

    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (open) activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const show = () => {
    typedRef.current.text = '';
    setActive(selectedIndex);
    setOpen(true);
  };

  const choose = (index: number) => {
    const option = options.at(index);
    if (option) onChange(option.value);
    setOpen(false);
  };

  const findTyped = (key: string) => {
    if (key.length !== 1) return null;
    const now = Date.now();
    const typed = typedRef.current;
    typed.text = now - typed.at > TYPING_PAUSE_MS ? key : typed.text + key;
    typed.at = now;
    return optionStartingWith(options.map((option) => option.label), typed.text, active);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      show();
      return;
    }

    if (event.key === 'Tab') {
      setOpen(false);
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(active);
      return;
    }

    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const next = optionAfterKey(event.key, active, options.length) ?? findTyped(event.key);
    if (next === null) return;
    event.preventDefault();
    setActive(next);
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
        className="flex w-full items-center justify-between gap-3 rounded-md border border-white/10 bg-white/[0.05] px-2.5 py-2 text-left text-[11px] text-white outline-none transition hover:bg-white/[0.08] focus:border-[#4fc3a1]"
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={handleKeyDown}
        onBlur={() => setOpen(false)}
      >
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 truncate font-medium">{selected?.icon ? <selected.icon size={13} className="shrink-0 text-[#4fc3a1]" /> : null}<span className="truncate">{selected?.label ?? ''}</span></span>
          {selected?.description && <span className="mt-0.5 block truncate text-[10px] text-white/35">{selected.description}</span>}
        </span>
        <ChevronDown size={14} className={`shrink-0 text-white/35 transition ${open ? 'rotate-180 text-[#4fc3a1]' : ''}`} />
      </button>

      {open && (
        <div
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 max-h-60 overflow-auto rounded-lg border border-white/10 bg-[#0b0f15] p-1 shadow-2xl shadow-black/50"
          // A press on the list must not take the focus from the button.
          onMouseDown={(event) => event.preventDefault()}
        >
          {options.map((option, index) => {
            const isSelected = index === selectedIndex;
            const isActive = index === active;
            return (
              <div
                key={String(option.value)}
                ref={isActive ? activeRef : undefined}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={isSelected}
                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-[11px] transition ${isSelected ? 'bg-[#4fc3a1]/12 text-white' : isActive ? 'bg-white/[0.08] text-white' : 'text-white/60'} ${isActive ? 'ring-1 ring-inset ring-[#4fc3a1]/70' : ''}`}
                onMouseMove={() => setActive(index)}
                onClick={() => choose(index)}
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 truncate font-medium">{option.icon ? <option.icon size={13} className="shrink-0 text-[#4fc3a1]" /> : null}<span className="truncate">{option.label}</span></span>
                  {option.description && <span className="mt-0.5 block truncate text-[10px] text-white/35">{option.description}</span>}
                </span>
                {isSelected && <Check size={13} className="shrink-0 text-[#4fc3a1]" />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
