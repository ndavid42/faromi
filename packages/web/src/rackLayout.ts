import type { Tile } from '@faromi/engine';

/**
 * The player's own arrangement of the rack, like on the real one: each tile sits in a place
 * (slot) of a grid, gaps allowed. Tiles without a place fill free places in the sorted order:
 * after a sort from the start, and once the player has arranged tiles, after the last of them
 * (a newly drawn tile must not land in a gap the player left between two groups).
 */
export type Slots = Record<number, number>;

/** The rack as cells: a tile or null for a gap. Always whole rows, at least `minRows`. */
export function layoutRack(sorted: Tile[], slots: Slots, cols: number, minRows = 2): (Tile | null)[] {
  const cells: (Tile | null)[] = [];
  const free: Tile[] = [];
  for (const t of sorted) {
    const s = slots[t.id];
    if (s !== undefined && s >= 0 && !cells[s]) cells[s] = t;
    else free.push(t);
  }
  // After the last arranged tile (from 0 when nothing is arranged); when the rows are full there,
  // into the first gap instead.
  const capacity = Math.max(minRows * cols, Math.ceil(cells.length / cols) * cols);
  let i = cells.length;
  for (const t of free) {
    while (cells[i]) i++;
    if (i >= capacity) {
      const gap = Array.from({ length: capacity }, (_, k) => k).find((k) => !cells[k]);
      if (gap !== undefined) i = gap;
    }
    cells[i] = t;
  }
  const rows = Math.max(minRows, Math.ceil(cells.length / cols));
  const out: (Tile | null)[] = [];
  for (let k = 0; k < rows * cols; k++) out.push(cells[k] ?? null);
  return out;
}

/**
 * Puts the dragged tiles at `at` and after it, in order. A tile in the way moves one place on,
 * and so on, until a gap takes up the shift. Returns the places of all tiles.
 */
export function placeTiles(cells: (Tile | null)[], ids: number[], at: number): Slots {
  const moving = new Set(ids);
  const row: (number | null)[] = cells.map((c) => (c && !moving.has(c.id) ? c.id : null));
  let pos = at;
  for (const id of ids) {
    let carry: number | null = id;
    let k = pos;
    while (carry !== null) {
      const here: number | null = row[k] ?? null;
      row[k] = carry;
      carry = here;
      k++;
    }
    pos++;
  }
  const slots: Slots = {};
  row.forEach((id, k) => {
    if (id !== null && id !== undefined) slots[id] = k;
  });
  return slots;
}
