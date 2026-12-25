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
 * One letter goes on to the next match; more letters may stay where they are.
 */
export function optionStartingWith(labels: string[], typed: string, active: number): number | null {
  const wanted = typed.toLocaleLowerCase();
  const from = typed.length === 1 ? active + 1 : active;
  for (let step = 0; step < labels.length; step += 1) {
    const index = (from + step) % labels.length;
    if (labels[index].toLocaleLowerCase().startsWith(wanted)) return index;
  }
  return null;
}
