/**
 * ParkingContext — Smart Parking Allocation System
 *
 * Frontend wrapper for backend allocation logic
 * - Backend handles: HashMap<vehicleNumber, slotId> + Min-Heap allocation via C++ or Node.js
 * - Frontend: Makes API calls to /park, /remove endpoints
 * - No local business logic in frontend
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

export type SpotStatus = "available" | "occupied" | "allocated";
export type SpotType = "car" | "bike" | "premium";
export type ParkingVehicleCategory = "car" | "bike";

export interface ParkingSpot {
  id: string;
  zone: "A" | "B";
  row: number;
  col: number;
  status: SpotStatus;
  type: SpotType;
  vehicleNumber?: string;
  distance?: number;
}

export interface ParkingState {
  spots: ParkingSpot[];
  selectedGate: "Gate 1" | "Gate 2";
  routeEntryGate: "Gate 1" | "Gate 2" | null;
  parkingVehicleCategory: ParkingVehicleCategory;
  allocatedSpot: ParkingSpot | null;
  parkedVehiclesList: [string, string][];
}

interface ParkingContextType extends ParkingState {
  setSelectedGate: (gate: "Gate 1" | "Gate 2") => void;
  setParkingVehicleCategory: (c: ParkingVehicleCategory) => void;
  parkVehicle: (
    vehicleNumber: string,
    gate: "Gate 1" | "Gate 2"
  ) => Promise<{ success: boolean; spot?: ParkingSpot; error?: string }>;
  removeVehicle: (
    vehicleNumber: string
  ) => Promise<{ success: boolean; error?: string }>;
  getStats: () => { total: number; available: number; occupied: number };
  getStatsForActiveCategory: () => {
    total: number;
    available: number;
    occupied: number;
  };
  nearestAvailableSpots: ParkingSpot[];
}

const ParkingContext = createContext<ParkingContextType | null>(null);

// Generate mock parking spots for display (UI grid)
function generateInitialSpots(): ParkingSpot[] {
  const spots: ParkingSpot[] = [];

  const addSpots = (
    zone: "A" | "B",
    type: SpotType,
    layout: { row: number; cols: number[] }[],
    rowOffset = 0
  ) => {
    layout.forEach(({ row, cols }) => {
      cols.forEach((col) => {
        const spotNumber = row + rowOffset + 1;
        const typePrefix = type === "bike" ? "B" : type === "premium" ? "P" : "";
        spots.push({
          id: `${zone}${spotNumber}${typePrefix ? typePrefix : ""}`,
          zone,
          row: row + rowOffset,
          col,
          status: "available",
          type,
        });
      });
    });
  };

  // Zone A — car
  addSpots("A", "car", [
    { row: 0, cols: [0, 1, 2, 3, 4] },
    { row: 1, cols: [0, 1, 2, 3, 4, 5] },
    { row: 2, cols: [0, 1, 2, 3] },
    { row: 3, cols: [0, 1, 2] },
    { row: 4, cols: [0, 1, 2, 3] },
    { row: 5, cols: [0, 1] },
  ]);
  // Zone A — bike (rows 10+)
  addSpots("A", "bike", [
    { row: 0, cols: [0, 1, 2] },
    { row: 1, cols: [0, 1] },
  ], 10);
  // Zone A — premium (rows 20+)
  addSpots("A", "premium", [{ row: 0, cols: [0, 1, 2, 3, 4, 5] }], 20);

  // Zone B — car
  addSpots("B", "car", [
    { row: 0, cols: [0, 1, 2, 3, 4] },
    { row: 1, cols: [0, 1, 2, 3, 4] },
    { row: 2, cols: [0, 1, 2, 3] },
    { row: 3, cols: [0, 1, 2] },
    { row: 4, cols: [0, 1, 2, 3] },
  ]);
  // Zone B — bike (rows 10+)
  addSpots("B", "bike", [
    { row: 0, cols: [0, 1, 2, 3] },
    { row: 1, cols: [0, 1, 2, 3] },
    { row: 2, cols: [0, 1, 2] },
    { row: 3, cols: [0, 1] },
  ], 10);

  return spots;
}

const CATEGORY_KEY = "parking_vehicle_category_v1";
const API_BASE_URL = "http://localhost:3001";

export function ParkingProvider({ children }: { children: React.ReactNode }) {
  const [spots, setSpots] = useState<ParkingSpot[]>([]);
  const [selectedGate, setSelectedGateState] = useState<"Gate 1" | "Gate 2">("Gate 1");
  const [parkingVehicleCategory, setParkingVehicleCategoryState] =
    useState<ParkingVehicleCategory>("car");
  const [allocatedSpot, setAllocatedSpot] = useState<ParkingSpot | null>(null);
  const [routeEntryGate, setRouteEntryGate] = useState<"Gate 1" | "Gate 2" | null>(null);
  const [nearestAvailableSpots, setNearestAvailableSpots] = useState<ParkingSpot[]>([]);
  const [parkedVehiclesList, setParkedVehiclesList] = useState<[string, string][]>([]);

  // Load initial data and persisted state
  useEffect(() => {
    (async () => {
      try {
        const freshSpots = generateInitialSpots();
        setSpots(freshSpots);
        setParkedVehiclesList([]);

        const storedCategory = await AsyncStorage.getItem(CATEGORY_KEY);
        if (storedCategory === "car" || storedCategory === "bike") {
          setParkingVehicleCategoryState(storedCategory);
        }
      } catch (error) {
        console.error("Error loading initial state:", error);
        setSpots(generateInitialSpots());
      }
    })();
  }, []);

  const setSelectedGate = useCallback((gate: "Gate 1" | "Gate 2") => {
    setSelectedGateState(gate);
  }, []);

  const setParkingVehicleCategory = useCallback((category: ParkingVehicleCategory) => {
    setParkingVehicleCategoryState(category);
    void AsyncStorage.setItem(CATEGORY_KEY, category);
  }, []);

  // Calculate nearest available slots whenever spots, gate, or category changes
  useEffect(() => {
    const gateCoords = selectedGate === "Gate 1" ? { row: 0, col: 0 } : { row: 17, col: 0 };
    
    // Filter available spots for current category
    const availableForCategory = spots.filter((s) => {
      if (s.status !== "available") return false;
      if (parkingVehicleCategory === "bike") return s.type === "bike";
      return s.type === "car" || s.type === "premium";
    });

    // Calculate distance and sort
    const withDistance = availableForCategory.map((spot) => {
      const dx = spot.col - gateCoords.col;
      const dy = spot.row - gateCoords.row;
      const distance = Math.sqrt(dx * dx + dy * dy);
      return { ...spot, distance };
    });

    // Sort by distance and take top 5
    const nearest = withDistance
      .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0))
      .slice(0, 5);

    setNearestAvailableSpots(nearest);
  }, [spots, selectedGate, parkingVehicleCategory]);

  /**
   * Park Vehicle — calls backend API
   */
  const parkVehicle = useCallback(
    async (vehicleNumber: string, gate: "Gate 1" | "Gate 2") => {
      try {
        const gateMap = { "Gate 1": "gate1", "Gate 2": "gate2" };
        const response = await fetch(`${API_BASE_URL}/park`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            vehicle: vehicleNumber.toUpperCase(),
            gate: gateMap[gate],
          }),
        });

        const data = await response.json();

        if (data.success) {
          // Backend returns slotId as 0-49, need to find corresponding spot
          const slotId = data.slotId;
          
          setSpots((prev) => {
            const updated = [...prev];
            // slotId 0-49 corresponds to position in the spots array
            if (slotId >= 0 && slotId < updated.length) {
              updated[slotId] = {
                ...updated[slotId],
                status: "allocated" as SpotStatus,
                vehicleNumber,
              };
            }
            return updated;
          });

          // Update parked vehicles list with vehicle number and spot ID
          const newList: [string, string][] = [...parkedVehiclesList, [vehicleNumber, slotId.toString()]];
          setParkedVehiclesList(newList);
          await AsyncStorage.setItem("parked_vehicles_v2", JSON.stringify(newList));

          // Find and return the allocated spot using the slotId index
          const allocatedSpot = slotId >= 0 && slotId < spots.length ? spots[slotId] : null;
          
          if (allocatedSpot) {
            setRouteEntryGate(gate);
            setAllocatedSpot({ ...allocatedSpot, vehicleNumber, distance: data.distance });
            return { success: true, spot: allocatedSpot };
          } else {
            // Fallback - create spot from response
            const mockSpot: ParkingSpot = {
              id: `Slot${slotId}`,
              zone: slotId < 30 ? "A" : "B",
              row: Math.floor(slotId / 10),
              col: slotId % 10,
              status: "allocated",
              type: parkingVehicleCategory === "bike" ? "bike" : "car",
              vehicleNumber,
              distance: data.distance,
            };
            setRouteEntryGate(gate);
            setAllocatedSpot(mockSpot);
            return { success: true, spot: mockSpot };
          }
        } else {
          return { success: false, error: data.error || "Failed to park vehicle" };
        }
      } catch (error) {
        console.error("Park vehicle error:", error);
        return { success: false, error: "Network error" };
      }
    },
    [parkedVehiclesList, parkingVehicleCategory, spots]
  );

  /**
   * Remove Vehicle — calls backend API
   */
  const removeVehicle = useCallback(
    async (vehicleNumber: string) => {
      try {
        const response = await fetch(`${API_BASE_URL}/remove`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ vehicle: vehicleNumber.toUpperCase() }),
        });

        const data = await response.json();

        if (data.success) {
          // Update UI: mark spot as available
          const slotId = data.slotId;
          setSpots((prev) =>
            prev.map((s) =>
              s.id === slotId.toString() || s.id.includes(slotId.toString())
                ? { ...s, status: "available" as SpotStatus, vehicleNumber: undefined }
                : s
            )
          );

          // Update parked vehicles list
          const newList = parkedVehiclesList.filter(([v]) => v !== vehicleNumber);
          setParkedVehiclesList(newList);
          await AsyncStorage.setItem("parked_vehicles_v2", JSON.stringify(newList));

          if (allocatedSpot?.vehicleNumber === vehicleNumber) {
            setAllocatedSpot(null);
            setRouteEntryGate(null);
          }

          return { success: true };
        } else {
          return { success: false, error: data.error || "Failed to remove vehicle" };
        }
      } catch (error) {
        console.error("Remove vehicle error:", error);
        return { success: false, error: "Network error" };
      }
    },
    [parkedVehiclesList, allocatedSpot]
  );

  const getStats = useCallback(() => {
    const total = spots.length;
    const occupied = parkedVehiclesList.length;
    const available = total - occupied;
    return { total, available, occupied };
  }, [spots, parkedVehiclesList]);

  const getStatsForActiveCategory = useCallback(() => {
    const relevant = spots.filter((s) =>
      parkingVehicleCategory === "bike" ? s.type === "bike" : s.type === "car" || s.type === "premium"
    );
    const total = relevant.length;
    const occupied = parkedVehiclesList.length;
    const available = total - occupied;
    return { total, available, occupied };
  }, [spots, parkedVehiclesList, parkingVehicleCategory]);

  return (
    <ParkingContext.Provider
      value={{
        spots,
        selectedGate,
        routeEntryGate,
        parkingVehicleCategory,
        allocatedSpot,
        parkedVehiclesList,
        nearestAvailableSpots,
        setSelectedGate,
        setParkingVehicleCategory,
        parkVehicle,
        removeVehicle,
        getStats,
        getStatsForActiveCategory,
      }}
    >
      {children}
    </ParkingContext.Provider>
  );
}

export function useParkingContext() {
  const ctx = useContext(ParkingContext);
  if (!ctx) throw new Error("useParkingContext must be used within ParkingProvider");
  return ctx;
}
