/** The option a key moves to in an open list, or null when the key does not move. */
export function optionAfterKey(key: string, active: number, count: number): number | null {
  switch (key) {
    case 'ArrowDown':
      return Math.min(active + 1, count - 1);
    case 'ArrowUp':
      return Math.max(active - 1, 0);
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/**
 * The next option that starts with what was typed, going around the list.
 * One letter goes on to the next match, and so does the same letter again;
 * more letters may stay where they are.
 */
export function optionStartingWith(labels: string[], typed: string, active: number): number | null {
  const wanted = typed.toLocaleLowerCase();
  const find = (start: string, from: number) => {
    for (let step = 0; step < labels.length; step += 1) {
      const index = (from + step) % labels.length;
      if (labels[index].toLocaleLowerCase().startsWith(start)) return index;
    }
    return null;
  };

  const whole = find(wanted, wanted.length === 1 ? active + 1 : active);
  const isOneLetter = [...wanted].every((letter) => letter === wanted[0]);
  return whole ?? (isOneLetter ? find(wanted[0], active + 1) : null);
}
