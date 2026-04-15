/**
 * BFS Pathfinder for parking facility navigation.
 *
 * Models the parking facility as a 2D grid of nodes.
 * BFS guarantees the shortest path (minimum turns/steps).
 *
 * Grid layout per zone:
 *   Row 0   : main horizontal aisle (always walkable)
 *   Row 1-N : parking rows (spots + side aisles)
 *
 * Node types:
 *   "aisle"  — walkable corridor
 *   "spot"   — parking slot (walkable only if it's the destination)
 *   "wall"   — not traversable
 *   "gate"   — entry / exit point
 *   "lift"   — elevator node (connects Zone A ↔ Zone B)
 */

export type NodeType = "aisle" | "spot" | "wall" | "gate" | "lift";

export interface GridNode {
  row: number;
  col: number;
  type: NodeType;
  spotId?: string;  // set when type === "spot"
  zone: "A" | "B" | "connector";
}

export interface PathPoint {
  row: number;
  col: number;
  zone: "A" | "B" | "connector";
}

// Grid dimensions
const COLS = 8;
// Zone rows: 0 = aisle, 1-6 = parking rows, 7 = bottom buffer
const ZONE_ROWS = 8;
// Connector rows: 0 = elevator/lift passage
const CONNECTOR_ROWS = 2;

type Grid = GridNode[][];

export type NavigationPlacement = {
  id: string;
  zone: "A" | "B";
  absRow: number;
  col: number;
};

function createEmptyGrid(): Grid {
  return Array.from({ length: ZONE_ROWS + CONNECTOR_ROWS + ZONE_ROWS }, (_, absRow) =>
    Array.from({ length: COLS }, (_, col) => {
      if (absRow < ZONE_ROWS) {
        return { row: absRow, col, type: absRow === 0 ? "aisle" : "wall", zone: "A" as const };
      }
      if (absRow < ZONE_ROWS + CONNECTOR_ROWS) {
        return {
          row: absRow,
          col,
          type: col === 3 || col === 4 ? "lift" : "wall",
          zone: "connector" as const,
        };
      }
      const zoneRow = absRow - ZONE_ROWS - CONNECTOR_ROWS;
      return {
        row: absRow,
        col,
        type: zoneRow === ZONE_ROWS - 1 ? "aisle" : "wall",
        zone: "B" as const,
      };
    })
  );
}

/**
 * Map a parking spot from app data to a single navigation-grid cell.
 * Car uses the natural row/col layout; bike & premium use fixed bands so BFS stays valid.
 */
export function parkingSpotToNavigationPlacement(spot: {
  id: string;
  zone: "A" | "B";
  row: number;
  col: number;
  type: string;
}): NavigationPlacement | null {
  if (spot.type === "car") {
    if (spot.row >= 10) return null;
    const absRow =
      spot.zone === "A"
        ? spot.row + 1
        : ZONE_ROWS + CONNECTOR_ROWS + spot.row + 1;
    if (spot.col < 0 || spot.col >= COLS) return null;
    return { id: spot.id, zone: spot.zone, absRow, col: spot.col };
  }

  if (spot.type === "premium") {
    if (spot.zone !== "A" || spot.row < 10) return null;
    const col = 2 + spot.col;
    if (col >= COLS) return null;
    return { id: spot.id, zone: "A", absRow: 6, col };
  }

  if (spot.type === "bike") {
    if (spot.zone === "A") {
      // Never use col 7 — it is the vertical aisle for BFS. Bays sit at 5–6 only.
      if (spot.row === 10) {
        if (spot.col === 0) return { id: spot.id, zone: "A", absRow: 2, col: 6 };
        if (spot.col === 1) return { id: spot.id, zone: "A", absRow: 1, col: 6 };
        if (spot.col === 2) return { id: spot.id, zone: "A", absRow: 3, col: 6 };
      }
      if (spot.row === 11) {
        if (spot.col === 0) return { id: spot.id, zone: "A", absRow: 4, col: 5 };
        if (spot.col === 1) return { id: spot.id, zone: "A", absRow: 4, col: 6 };
      }
      return null;
    }
    const br = spot.row - 10;
    if (br < 0 || br > 3) return null;
    const absRows = [12, 13, 14, 15];
    const absRow = absRows[br];
    const widths = [4, 4, 3, 2];
    const w = widths[br];
    if (spot.col < 0 || spot.col >= w) return null;
    // Keep col 7 as the vertical aisle: bays occupy (COLS-1-w) .. (COLS-2)
    const col = COLS - 1 - w + spot.col;
    return { id: spot.id, zone: "B", absRow, col };
  }

  return null;
}

export function buildGridFromPlacements(placements: NavigationPlacement[]): Grid {
  const totalRows = ZONE_ROWS + CONNECTOR_ROWS + ZONE_ROWS;
  const grid = createEmptyGrid();

  for (const p of placements) {
    if (p.absRow < 0 || p.absRow >= totalRows || p.col < 0 || p.col >= COLS) continue;
    grid[p.absRow][p.col] = {
      row: p.absRow,
      col: p.col,
      type: "spot",
      spotId: p.id,
      zone: p.zone,
    };
  }

  for (let absRow = 1; absRow < ZONE_ROWS; absRow++) {
    if (grid[absRow][COLS - 1].type === "wall") {
      grid[absRow][COLS - 1] = { row: absRow, col: COLS - 1, type: "aisle", zone: "A" };
    }
  }
  for (
    let absRow = ZONE_ROWS + CONNECTOR_ROWS + 1;
    absRow < ZONE_ROWS + CONNECTOR_ROWS + ZONE_ROWS - 1;
    absRow++
  ) {
    if (grid[absRow][COLS - 1].type === "wall") {
      grid[absRow][COLS - 1] = { row: absRow, col: COLS - 1, type: "aisle", zone: "B" };
    }
  }

  return grid;
}

/**
 * Build the navigation grid for car, premium, and bike spots (shared layout with ParkingContext).
 */
export function buildNavigationGrid(
  spots: Array<{ id: string; zone: "A" | "B"; row: number; col: number; type: string }>
): Grid {
  const sorted = [...spots].sort((a, b) => {
    const rank = (t: string) =>
      t === "car" ? 0 : t === "premium" ? 1 : t === "bike" ? 2 : 3;
    return rank(a.type) - rank(b.type);
  });
  const placements = sorted
    .map(parkingSpotToNavigationPlacement)
    .filter((x): x is NavigationPlacement => x != null);
  const grid = buildGridFromPlacements(placements);
  pinGateCells(grid);
  return grid;
}

/** G1/G2 must stay aisle so BFS always starts on a walkable cell (spots must not overwrite gates). */
function pinGateCells(grid: Grid): void {
  const g2Row = ZONE_ROWS + CONNECTOR_ROWS + ZONE_ROWS - 1;
  const gates = [
    { row: 0, col: 3 },
    { row: g2Row, col: 3 },
  ];
  for (const { row, col } of gates) {
    const z = grid[row][col].zone;
    grid[row][col] = { row, col, type: "aisle", zone: z };
  }
}

/**
 * @deprecated Prefer buildNavigationGrid — kept as an alias for existing imports.
 */
export function buildGrid(
  spots: Array<{ id: string; zone: "A" | "B"; row: number; col: number; type: string }>
): Grid {
  return buildNavigationGrid(spots);
}

function isWalkableCell(node: GridNode): boolean {
  return (
    node.type === "aisle" ||
    node.type === "lift" ||
    node.type === "spot"
  );
}

/**
 * Horizontal moves: drive along the lane in front of a parking row — any bay in that row is passable.
 */
function canMoveHorizontally(grid: Grid, r: number, c0: number, c1: number): boolean {
  const a = grid[r][c0];
  const b = grid[r][c1];
  if (a.type === "wall" || b.type === "wall") return false;
  return isWalkableCell(a) && isWalkableCell(b);
}

/**
 * Vertical moves: only where a real aisle exists (side column, connector, bottom row)
 * or where the UI places a drive lane between two parking rows (matches PathNavigationMap strips).
 */
function canMoveVertically(grid: Grid, r0: number, r1: number, col: number): boolean {
  const lo = Math.min(r0, r1);
  const hi = Math.max(r0, r1);
  if (hi !== lo + 1) return false;
  const a = grid[lo][col];
  const b = grid[hi][col];
  if (a.type === "wall" || b.type === "wall") return false;

  // Continuous right-hand vertical aisle
  if (a.type === "aisle" && b.type === "aisle") return true;

  // Elevator shaft
  if (a.type === "lift" && b.type === "lift") return true;
  if (a.type === "lift" || b.type === "lift") {
    const other = a.type === "lift" ? b : a;
    return other.type === "aisle" || other.type === "lift" || other.type === "spot";
  }

  const walk = isWalkableCell(a) && isWalkableCell(b);
  if (!walk) return false;

  // Gate → first parking row
  if (lo === 0 && hi === 1) return true;

  // Zone A (abs 0–7): drive lanes between row pairs 1↔2, 3↔4, 5↔6; then 6↔7 into buffer
  if (lo <= 7 && hi <= 7) {
    if (lo === 1 && hi === 2) return true;
    if (lo === 3 && hi === 4) return true;
    if (lo === 5 && hi === 6) return true;
    if (lo === 6 && hi === 7) return true;
    return false;
  }

  // Connector
  if (lo === 7 && hi === 8) return true;
  if (lo === 8 && hi === 9) return true;
  if (lo === 9 && hi === 10) return true;

  // Zone B (abs 10–17): first row, drive lanes 11↔12, 13↔14, 15↔16, then 16↔17 (bottom aisle)
  if (lo >= 10 && hi <= 17) {
    if (lo === 10 && hi === 11) return true;
    if (lo === 11 && hi === 12) return true;
    if (lo === 13 && hi === 14) return true;
    if (lo === 15 && hi === 16) return true;
    if (lo === 16 && hi === 17) return true;
  }

  return false;
}

function canStep(grid: Grid, r: number, c: number, nr: number, nc: number): boolean {
  if (r === nr) return canMoveHorizontally(grid, r, c, nc);
  if (c === nc) return canMoveVertically(grid, r, nr, c);
  return false;
}

/** Adjacent non-wall walkable cells — guarantees a path exists within each connected component. */
function canStepRelaxed(grid: Grid, r: number, c: number, nr: number, nc: number): boolean {
  if (Math.abs(r - nr) + Math.abs(c - nc) !== 1) return false;
  const a = grid[r][c];
  const b = grid[nr][nc];
  if (a.type === "wall" || b.type === "wall") return false;
  return isWalkableCell(a) && isWalkableCell(b);
}

function runBfs(
  grid: Grid,
  gateRow: number,
  gateCol: number,
  targetSpotId: string,
  stepAllowed: (g: Grid, r: number, c: number, nr: number, nc: number) => boolean
): PathPoint[] | null {
  const totalRows = grid.length;
  const cols = grid[0].length;

  const visited = Array.from({ length: totalRows }, () => new Array(cols).fill(false));
  const parent: Map<string, string | null> = new Map();

  const key = (r: number, c: number) => `${r},${c}`;
  const startKey = key(gateRow, gateCol);
  if (grid[gateRow][gateCol].type === "wall") return null;

  const queue: [number, number][] = [[gateRow, gateCol]];
  visited[gateRow][gateCol] = true;
  parent.set(startKey, null);

  const directions: [number, number][] = [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ];

  let targetKey: string | null = null;

  while (queue.length > 0) {
    const [r, c] = queue.shift()!;
    const node = grid[r][c];

    if (node.type === "spot" && node.spotId === targetSpotId) {
      targetKey = key(r, c);
      break;
    }

    for (const [dr, dc] of directions) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= totalRows || nc < 0 || nc >= cols) continue;
      if (visited[nr][nc]) continue;

      const neighbour = grid[nr][nc];
      if (neighbour.type === "wall") continue;

      if (!stepAllowed(grid, r, c, nr, nc)) continue;

      if (!isWalkableCell(neighbour)) continue;

      visited[nr][nc] = true;
      parent.set(key(nr, nc), key(r, c));
      queue.push([nr, nc]);
    }
  }

  if (!targetKey) return null;

  const path: PathPoint[] = [];
  let cur: string | null = targetKey;
  while (cur !== null) {
    const [r, c] = cur.split(",").map(Number);
    path.unshift({ row: r, col: c, zone: grid[r][c].zone });
    cur = parent.get(cur) ?? null;
  }
  return path;
}

/**
 * BFS from gate → target bay. Uses drive-lane-aware rules first; if no route (e.g. edge layout),
 * falls back to relaxed adjacency so a line always draws from Gate 1 / Gate 2 to any on-grid slot.
 */
export function bfsPath(
  grid: Grid,
  gateRow: number,
  gateCol: number,
  targetSpotId: string
): PathPoint[] | null {
  const strict = runBfs(grid, gateRow, gateCol, targetSpotId, canStep);
  if (strict) return strict;
  return runBfs(grid, gateRow, gateCol, targetSpotId, canStepRelaxed);
}

/**
 * Get gate grid coordinates for a given gate selection.
 */
export function getGateCoords(gate: "Gate 1" | "Gate 2"): { row: number; col: number } {
  if (gate === "Gate 1") {
    return { row: 0, col: 3 }; // Top of Zone A, center column
  } else {
    return { row: ZONE_ROWS + CONNECTOR_ROWS + ZONE_ROWS - 1, col: 3 }; // Bottom of Zone B
  }
}
