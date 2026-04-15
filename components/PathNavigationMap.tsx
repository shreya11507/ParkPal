/**
 * PathNavigationMap
 *
 * Top-down BFS route map for the parking facility.
 *
 * Visual layout: Zone A → Elevator → Zone B (aligned with app spot data).
 *   Zone A → Elevator → Zone B
 *
 * Drive lanes are shown as clearly-labelled horizontal strips
 * between each pair of spot rows. After Park, the BFS path is drawn as a
 * solid blue line with highlighted cells so drivers can follow gate → lane → bay.
 * Car bays use a wide slot + “C”, bike bays a narrow slot + “B”, premium + “★”.
 * STEP_X / VSTEP add fixed gaps between bays and extra PAD_X so routes read clearly.
 */
import React, { useEffect, useMemo, useRef } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Line,
  Polygon,
  Polyline,
  Rect,
  Stop,
  Text as SvgText,
} from "react-native-svg";

import { useParkingContext, type ParkingSpot, type SpotType } from "@/contexts/ParkingContext";
import { useColors } from "@/hooks/useColors";
import {
  buildNavigationGrid,
  bfsPath,
  getGateCoords,
  PathPoint,
} from "@/utils/PathFinder";

// ---------------------------------------------------------------------------
// Layout constants
// ---------------------------------------------------------------------------
/** Inner bay size (drawn rect); STEP_X / VSTEP add aisle gaps between bays */
const CELL = 26;
const GAP_X = 6; // horizontal aisle between columns (path can read through gaps)
const GAP_Y = 5; // vertical gap between grid rows (under/between bay rows)
const STEP_X = CELL + GAP_X;
const VSTEP = CELL + GAP_Y;
const LANE_H = 18;
/** Extra side margin so the route line is not clipped at the SVG edge */
const PAD_X = 22;
const PAD_TOP = 44;
const PAD_BOT = 40;
const COLS = 8;

/** Total width of the slot grid (gaps included) */
const GRID_W = COLS * CELL + (COLS - 1) * GAP_X;

/** Route from gate → slot after Park (solid, high contrast on cream map) */
const ROUTE_STROKE = "#0369a1";
const ROUTE_GLOW = "#0ea5e9";
const ROUTE_CELL_FILL = "#bae6fd";
const ROUTE_ARROW_FILL = "#0369a1";

const BIKE_SLOT_FILL = "#0d9488";
const PREMIUM_STROKE = "#ca8a04";

// In Zone A, drive lanes appear between grid rows (1→2), (3→4), (5→6)
// i.e. after odd absRows 1,3,5  → 3 drive lanes
// Same pattern in Zone B (absRows 11,13,15)
// Connector (absRows 8–9): no drive lanes
const ZONE_ROWS = 8;
const CONN_ROWS = 2;
const TOTAL_GRID_ROWS = ZONE_ROWS + CONN_ROWS + ZONE_ROWS;

const ZONE_A_LANES = 3; // drive lanes inside Zone A
const ZONE_B_LANES = 3; // drive lanes inside Zone B

const SVG_W = GRID_W + PAD_X * 2;
const SVG_H =
  TOTAL_GRID_ROWS * VSTEP +
  (ZONE_A_LANES + ZONE_B_LANES) * LANE_H +
  PAD_TOP +
  PAD_BOT;

// ---------------------------------------------------------------------------
// Coordinate helpers
// ---------------------------------------------------------------------------

/** Number of drive-lane pixels that appear ABOVE this absolute grid row */
function lanesAbovePx(absRow: number): number {
  if (absRow <= 1) return 0; // Zone A rows 0-1 → no lane above yet
  if (absRow <= 7) return Math.floor(absRow / 2) * LANE_H; // Zone A rows 2-7
  if (absRow <= 9) return ZONE_A_LANES * LANE_H; // connector
  // Zone B rows 10-17
  return (ZONE_A_LANES + Math.floor((absRow - 10) / 2)) * LANE_H;
}

function toSVG(row: number, col: number) {
  return {
    x: PAD_X + col * STEP_X + CELL / 2,
    y: PAD_TOP + row * VSTEP + lanesAbovePx(row) + CELL / 2,
  };
}

/** Top-y pixel of a grid row (excludes the CELL/2 centre offset) */
function rowTopY(absRow: number): number {
  return PAD_TOP + absRow * VSTEP + lanesAbovePx(absRow);
}

/** Y positions of the drive-lane strips */
function driveLaneStrips(): { y: number; label: string; dir: "→" | "←" }[] {
  const strips: { y: number; label: string; dir: "→" | "←" }[] = [];

  // Zone A: after rows 1, 3, 5  (between absRow pairs 1-2, 3-4, 5-6)
  const zaDriveAfter = [1, 3, 5];
  zaDriveAfter.forEach((afterRow, idx) => {
    const y = rowTopY(afterRow) + VSTEP; // below row `afterRow` (slot + row gap)
    strips.push({ y, label: `DRIVE LANE A${idx + 1}`, dir: idx % 2 === 0 ? "→" : "←" });
  });

  // Zone B: after absRows 11, 13, 15
  const zbDriveAfter = [11, 13, 15];
  zbDriveAfter.forEach((afterRow, idx) => {
    const y = rowTopY(afterRow) + VSTEP;
    strips.push({ y, label: `DRIVE LANE B${idx + 1}`, dir: idx % 2 === 0 ? "→" : "←" });
  });

  return strips;
}

function pointsStr(pts: { x: number; y: number }[]): string {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
}

function arrowPolygon(
  from: { x: number; y: number },
  to: { x: number; y: number },
  size = 5
): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const tip = { x: to.x + ux * size, y: to.y + uy * size };
  const b1 = { x: to.x + px * size * 0.6, y: to.y + py * size * 0.6 };
  const b2 = { x: to.x - px * size * 0.6, y: to.y - py * size * 0.6 };
  return `${tip.x.toFixed(1)},${tip.y.toFixed(1)} ${b1.x.toFixed(1)},${b1.y.toFixed(1)} ${b2.x.toFixed(1)},${b2.y.toFixed(1)}`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function PathNavigationMap() {
  const { spots, allocatedSpot, selectedGate, routeEntryGate, parkingVehicleCategory, nearestAvailableSpots } = useParkingContext();
  const colors = useColors();

  /** Gate the driver entered when this slot was assigned — keeps BFS correct if UI gate is toggled later. */
  const gateForNavigation =
    allocatedSpot != null ? routeEntryGate ?? selectedGate : selectedGate;

  const grid = useMemo(() => buildNavigationGrid(spots), [spots]);

  // Use the first nearest available slot from context (already calculated correctly)
  const nearestSlot = nearestAvailableSpots.length > 0 ? nearestAvailableSpots[0] : null;

  const bfsResult = useMemo<PathPoint[] | null>(() => {
    if (!allocatedSpot) return null;
    const { row: gRow, col: gCol } = getGateCoords(gateForNavigation);
    return bfsPath(grid, gRow, gCol, allocatedSpot.id);
  }, [allocatedSpot?.id, gateForNavigation, grid]);

  const svgPts = useMemo(
    () => (bfsResult ?? []).map((p) => toSVG(p.row, p.col)),
    [bfsResult]
  );

  const pathSet = useMemo<Set<string>>(
    () => new Set((bfsResult ?? []).map((p) => `${p.row},${p.col}`)),
    [bfsResult]
  );

  const spotById = useMemo(() => {
    const m = new Map<string, ParkingSpot>();
    for (const s of spots) m.set(s.id, s);
    return m;
  }, [spots]);

  // Pulsing animation for the destination ring
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    pulse.setValue(1);
    if (!allocatedSpot) return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.25, duration: 600, useNativeDriver: false }),
        Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: false }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [allocatedSpot?.id]);

  const targetNode = useMemo(
    () =>
      allocatedSpot
        ? grid.flat().find((n) => n.spotId === allocatedSpot.id)
        : null,
    [allocatedSpot?.id, grid]
  );
  const targetSVG = targetNode ? toSVG(targetNode.row, targetNode.col) : null;

  const arrowPts = useMemo(() => {
    const arr: { from: { x: number; y: number }; to: { x: number; y: number } }[] = [];
    const step = svgPts.length > 14 ? 2 : 3;
    for (let i = 2; i < svgPts.length; i += step) {
      arr.push({ from: svgPts[i - 1], to: svgPts[i] });
    }
    return arr;
  }, [svgPts]);

  const gate1SVG = toSVG(0, 3);
  const gate2SVG = toSVG(TOTAL_GRID_ROWS - 1, 3);
  const lanes = useMemo(() => driveLaneStrips(), []);

  const slotGlyph = (
    spotType: SpotType | undefined,
    status: ParkingSpot["status"],
    inPath: boolean,
    isTargetCell: boolean
  ): string | null => {
    // Show ✕ for occupied/allocated slots (always)
    if (status === "occupied" || status === "allocated") return "✕";
    // Show nothing on target cell (star is drawn separately)
    if (isTargetCell) return null;
    if (inPath) return "·";
    if (spotType === "bike") return "B";
    if (spotType === "premium") return "C";
    return "C";
  };

  // -----------------------------------------------------------------------
  // Draw grid cells
  // -----------------------------------------------------------------------
  const cells: React.ReactNode[] = [];
  for (let row = 0; row < TOTAL_GRID_ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const node = grid[row]?.[col];
      if (!node || node.type === "wall") continue;

      const { x, y } = toSVG(row, col);
      const isTarget = Boolean(allocatedSpot && node.spotId === allocatedSpot.id);
      const inPath = pathSet.has(`${row},${col}`);
      const spotData = node.spotId ? spotById.get(node.spotId) : undefined;
      const status = spotData?.status ?? "available";
      const spotType = spotData?.type;
      
      // Check if this spot is in the nearest available slots
      const isNearestSlot = spotData && nearestSlot && spotData.id === nearestSlot.id;

      const slotBlue = "#2563eb";
      const slotRed = colors.occupied;
      const isBikeSpot = node.type === "spot" && spotType === "bike";
      const isPremiumSpot = node.type === "spot" && spotType === "premium";

      let rx0 = x - CELL / 2 + 1.5;
      let ry0 = y - CELL / 2 + 1.5;
      let rw = CELL - 3;
      let rh = CELL - 3;
      let cornerR = node.type === "spot" || isTarget ? 4 : 2;
      if (isBikeSpot) {
        rw = CELL - 10;
        rh = CELL - 5;
        rx0 = x - rw / 2;
        ry0 = y - rh / 2;
        cornerR = 5;
      }

      let fill: string;
      if (isTarget) fill = slotBlue;
      else if (node.type === "lift") fill = "#b8a88a";
      else if (node.type === "aisle" && row === 0) fill = "#d4c9b8";
      else if (node.type === "aisle") fill = inPath ? ROUTE_CELL_FILL : "#ddd5c8";
      else if (node.type === "spot") {
        if (status === "occupied" || status === "allocated") fill = slotRed;
        else if (isNearestSlot) fill = slotBlue; // Highlight nearest slot
        else if (inPath) fill = ROUTE_CELL_FILL;
        else if (spotType === "bike") fill = BIKE_SLOT_FILL;
        else fill = colors.available;
      } else fill = "#ddd5c8";

      const showPremiumRing =
        isPremiumSpot &&
        !isTarget &&
        !isNearestSlot &&
        status === "available" &&
        !inPath;

      const glyph = node.type === "spot" ? slotGlyph(spotType, status, inPath, isTarget) : null;

      cells.push(
        <G key={`${row}-${col}`}>
          <Rect
            x={rx0}
            y={ry0}
            width={rw}
            height={rh}
            rx={cornerR}
            fill={fill}
            opacity={0.95}
            stroke={showPremiumRing ? PREMIUM_STROKE : "none"}
            strokeWidth={showPremiumRing ? 2 : 0}
          />
          {node.type === "spot" && !isBikeSpot && col > 0 && (
            <Line
              x1={x - CELL / 2 + 1.5} y1={y - CELL / 2 + 4}
              x2={x - CELL / 2 + 1.5} y2={y + CELL / 2 - 4}
              stroke="rgba(255,255,255,0.35)" strokeWidth={1}
            />
          )}
          {isTarget && (
            <SvgText x={x} y={y + 5} fontSize="13" textAnchor="middle" fill="#fff" fontWeight="bold">★</SvgText>
          )}
          {glyph != null && (
            <SvgText
              x={x}
              y={y + 3.5}
              fontSize={glyph === "✕" ? 10 : spotType === "premium" && glyph === "★" ? 9 : 7.5}
              textAnchor="middle"
              fill={status === "occupied" || status === "allocated" ? "#fff" : "rgba(255,255,255,0.95)"}
              fontWeight="bold"
            >
              {glyph}
            </SvgText>
          )}
          {node.type === "lift" && (
            <SvgText x={x} y={y + 4} fontSize="9" textAnchor="middle" fill="#7c6a58">⇕</SvgText>
          )}
        </G>
      );
    }
  }

  // -----------------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------------
  return (
    <View
      style={[
        styles.wrapper,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Text style={styles.titleIcon}>🗺️</Text>
          <Text style={[styles.title, { color: colors.foreground }]}>
            Navigation Map
          </Text>
        </View>
        <View
          style={[
            styles.badge,
            {
              backgroundColor: allocatedSpot ? "#dbeafe" : "#dcfce7",
            },
          ]}
        >
          <Text
            style={[
              styles.badgeText,
              { color: allocatedSpot ? "#1d4ed8" : "#15803d" },
            ]}
          >
            {allocatedSpot ? "Live route" : "Facility map"}
          </Text>
        </View>
      </View>
      <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
        {allocatedSpot ? (
          <>
            {gateForNavigation} → Slot {allocatedSpot.id} · Zone {allocatedSpot.zone} ·{" "}
            {allocatedSpot.type === "bike"
              ? "🚲 Bike"
              : "🚗 Car"}
            {bfsResult ? `  ·  ${bfsResult.length} steps` : "  ·  no route"}
          </>
        ) : nearestSlot ? (
          <>
            Nearest slot: {nearestSlot.id} ({nearestSlot.type === "bike" ? "🚲 Bike" : "🚗 Car"}) — Blue dashed line shows direction
          </>
        ) : (
          <>
            C = Car, B = Bike, ✕ = Occupied. Blue path shows your route after parking.
          </>
        )}
      </Text>

      {/* SVG map */}
      <View style={styles.mapWrap}>
        <Svg width={SVG_W} height={SVG_H} viewBox={`0 0 ${SVG_W} ${SVG_H}`}>
          <Defs>
            <LinearGradient id="zoneABg" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#f5f0e8" stopOpacity="1" />
              <Stop offset="1" stopColor="#ede8df" stopOpacity="1" />
            </LinearGradient>
            <LinearGradient id="zoneBBg" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#ede8df" stopOpacity="1" />
              <Stop offset="1" stopColor="#e4dfd8" stopOpacity="1" />
            </LinearGradient>
          </Defs>

          {/* Zone A background */}
          <Rect
            x={PAD_X} y={PAD_TOP}
            width={GRID_W}
            height={ZONE_ROWS * VSTEP + ZONE_A_LANES * LANE_H}
            rx={6} fill="url(#zoneABg)"
          />

          {/* Connector background */}
          <Rect
            x={PAD_X}
            y={PAD_TOP + ZONE_ROWS * VSTEP + ZONE_A_LANES * LANE_H}
            width={GRID_W}
            height={CONN_ROWS * VSTEP}
            fill="#ddd5c8"
          />

          {/* Zone B background */}
          <Rect
            x={PAD_X}
            y={PAD_TOP + (ZONE_ROWS + CONN_ROWS) * VSTEP + ZONE_A_LANES * LANE_H}
            width={GRID_W}
            height={ZONE_ROWS * VSTEP + ZONE_B_LANES * LANE_H}
            rx={6} fill="url(#zoneBBg)"
          />

          {/* Drive lane strips */}
          {lanes.map((lane) => (
            <G key={lane.label}>
              <Rect
                x={PAD_X} y={lane.y}
                width={GRID_W} height={LANE_H}
                fill="#d0c8bc" opacity={0.85}
              />
              {/* Lane arrows */}
              {Array.from({ length: 5 }).map((_, i) => (
                <SvgText
                  key={i}
                  x={PAD_X + 16 + i * (GRID_W / 5)}
                  y={lane.y + LANE_H / 2 + 4}
                  fontSize="10" fill="#8a7860" textAnchor="middle"
                >
                  {lane.dir}
                </SvgText>
              ))}
              <SvgText
                x={PAD_X + GRID_W / 2}
                y={lane.y + LANE_H / 2 - 2}
                fontSize="6.5" textAnchor="middle" fill="#8a7860" fontWeight="bold"
              >
                {lane.label}
              </SvgText>
            </G>
          ))}

          {/* Grid cells */}
          {cells}

          {/* Zone labels */}
          <SvgText x={PAD_X + 4} y={PAD_TOP + 13} fontSize="8" fill="#8a7860" fontWeight="bold">
            ZONE A
          </SvgText>
          <SvgText
            x={PAD_X + 4}
            y={PAD_TOP + (ZONE_ROWS + CONN_ROWS) * VSTEP + ZONE_A_LANES * LANE_H + 13}
            fontSize="8" fill="#8a7860" fontWeight="bold"
          >
            ZONE B
          </SvgText>

          {/* Elevator label */}
          <SvgText
            x={SVG_W / 2}
            y={PAD_TOP + ZONE_ROWS * VSTEP + ZONE_A_LANES * LANE_H + CONN_ROWS * VSTEP / 2 + 4}
            fontSize="8.5" textAnchor="middle" fill="#7c6a58" fontWeight="bold"
          >
            ⇅ ELEVATOR
          </SvgText>

          {/* GATE 1 */}
          <Circle cx={gate1SVG.x} cy={PAD_TOP - 16} r={10} fill="#1e3a5f" opacity={0.95} />
          <SvgText x={gate1SVG.x} y={PAD_TOP - 12} fontSize="8.5" textAnchor="middle" fill="#fff" fontWeight="bold">G1</SvgText>
          <SvgText x={gate1SVG.x} y={PAD_TOP - 30} fontSize="9.5" textAnchor="middle" fill="#1e3a5f" fontWeight="bold">▼ GATE 1</SvgText>

          {/* GATE 2 — on bottom aisle cell (same as BFS start) so the route line meets the marker */}
          <SvgText
            x={gate2SVG.x}
            y={gate2SVG.y - CELL / 2 - 14}
            fontSize="9.5" textAnchor="middle" fill="#1e3a5f" fontWeight="bold"
          >▲ GATE 2</SvgText>
          <Circle cx={gate2SVG.x} cy={gate2SVG.y} r={10} fill="#1e3a5f" opacity={0.95} />
          <SvgText
            x={gate2SVG.x}
            y={gate2SVG.y + 4}
            fontSize="8.5" textAnchor="middle" fill="#fff" fontWeight="bold"
          >G2</SvgText>

          {/* Start car/bike icon */}
          {allocatedSpot && svgPts.length >= 1 && (
            <SvgText x={svgPts[0].x - 14} y={svgPts[0].y + 5} fontSize="14" textAnchor="middle">
              {allocatedSpot.type === "bike" ? "🚲" : "🚗"}
            </SvgText>
          )}

          {/* Start icon for nearest slot preview */}
          {!allocatedSpot && nearestSlot && (
            <SvgText x={gateForNavigation === "Gate 1" ? gate1SVG.x - 14 : gate2SVG.x - 14} y={gateForNavigation === "Gate 1" ? gate1SVG.y + 5 : gate2SVG.y + 5} fontSize="14" textAnchor="middle">
              {parkingVehicleCategory === "bike" ? "🚲" : "🚗"}
            </SvgText>
          )}

          {/* Blue line to nearest available slot (when no allocation) */}
          {!allocatedSpot && nearestSlot && (
            <G pointerEvents="none">
              <Line
                x1={gateForNavigation === "Gate 1" ? gate1SVG.x : gate2SVG.x}
                y1={gateForNavigation === "Gate 1" ? gate1SVG.y : gate2SVG.y}
                x2={toSVG(nearestSlot.row, nearestSlot.col).x}
                y2={toSVG(nearestSlot.row, nearestSlot.col).y}
                stroke="#0369a1"
                strokeWidth={3}
                strokeDasharray="5,5"
                opacity={0.7}
              />
              <Circle
                cx={toSVG(nearestSlot.row, nearestSlot.col).x}
                cy={toSVG(nearestSlot.row, nearestSlot.col).y}
                r={CELL / 2 + 2}
                fill="none"
                stroke="#0ea5e9"
                strokeWidth={2}
                opacity={0.6}
              />
            </G>
          )}

          {/* Destination pulse rings (static — animated ring handled below) */}
          {allocatedSpot && targetSVG && (
            <>
              <Circle cx={targetSVG.x} cy={targetSVG.y} r={CELL / 2 - 1} fill="none" stroke="#fff" strokeWidth={1.5} />
              <Circle cx={targetSVG.x} cy={targetSVG.y} r={CELL / 2 + 4} fill="none" stroke="#2563eb" strokeWidth={1.5} opacity={0.4} />
            </>
          )}

          {/* Route on top of cells/labels so it is always visible (web + native) */}
          {svgPts.length >= 2 && (
            <G pointerEvents="none">
              <Polyline
                points={pointsStr(svgPts)}
                fill="none"
                stroke={ROUTE_GLOW}
                strokeWidth={10}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.38}
              />
              <Polyline
                points={pointsStr(svgPts)}
                fill="none"
                stroke={ROUTE_STROKE}
                strokeWidth={4.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={1}
              />
              {arrowPts.map((a, i) => (
                <Polygon
                  key={i}
                  points={arrowPolygon(a.from, a.to, 5.5)}
                  fill={ROUTE_ARROW_FILL}
                  opacity={0.95}
                />
              ))}
            </G>
          )}
        </Svg>

        {/* Animated pulsing border on target slot */}
        {allocatedSpot && targetSVG && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.pulseRing,
              {
                left: targetSVG.x - CELL / 2 - 5,
                top: targetSVG.y - CELL / 2 - 5,
                width: CELL + 10,
                height: CELL + 10,
                borderRadius: (CELL + 10) / 2,
                borderColor: "#2563eb",
                opacity: pulse,
              },
            ]}
          />
        )}
      </View>

      {/* Legend removed */}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  wrapper: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginHorizontal: 16,
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 2,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  titleIcon: { fontSize: 16 },
  title: { fontSize: 15, fontFamily: "Inter_700Bold" },
  badge: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 10, fontFamily: "Inter_700Bold", letterSpacing: 0.8 },
  subtitle: { fontSize: 12, fontFamily: "Inter_400Regular", marginBottom: 10 },
  mapWrap: {
    alignItems: "center",
    position: "relative",
    overflow: "visible",
  },
  pulseRing: {
    position: "absolute",
    borderWidth: 2.5,
    backgroundColor: "transparent",
  },
});
