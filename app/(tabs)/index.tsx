import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const logoImg = require("@/assets/images/parkpal-logo.png");

import { WEB_FRAME_BREAKPOINT } from "@/components/MobileWebShell";
import PathNavigationMap from "@/components/PathNavigationMap";
import StatCard from "@/components/StatCard";
import ToastMessage from "@/components/ToastMessage";
import { useParkingContext } from "@/contexts/ParkingContext";
import { useColors } from "@/hooks/useColors";

const GATES = ["Gate 1", "Gate 2"] as const;

// ---------------------------------------------------------------------------
// Nearest Slots Panel — shows MinHeap top-5 results
// ---------------------------------------------------------------------------
function NearestSlotsPanel() {
  const { nearestAvailableSpots, selectedGate, parkingVehicleCategory } =
    useParkingContext();
  const colors = useColors();

  const typeIcon: Record<string, string> = { car: "🚗", bike: "🚲", premium: "⭐" };

  return (
    <View style={[nearestStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={nearestStyles.headerRow}>
        <View style={nearestStyles.titleRow}>
          <Feather name="zap" size={14} color="#f59e0b" />
          <Text style={[nearestStyles.title, { color: colors.foreground }]}>
            Nearest Available Slots
          </Text>
        </View>
        <View style={[nearestStyles.badge, { backgroundColor: "#fef3c7" }]}>
          <Text style={[nearestStyles.badgeText, { color: "#92400e" }]}>Min-Heap</Text>
        </View>
      </View>
      <Text style={[nearestStyles.sub, { color: colors.mutedForeground }]}>
        Sorted by distance from {selectedGate} ·{" "}
        {parkingVehicleCategory === "bike"
          ? "bike bays only"
          : "car & premium bays"}
      </Text>

      {nearestAvailableSpots.length === 0 ? (
        <Text style={[nearestStyles.empty, { color: colors.mutedForeground }]}>
          No available slots
        </Text>
      ) : (
        nearestAvailableSpots.map((spot, i) => (
          <View
            key={spot.id}
            style={[
              nearestStyles.row,
              { borderBottomColor: colors.border },
              i === nearestAvailableSpots.length - 1 && { borderBottomWidth: 0 },
            ]}
          >
            <View style={[nearestStyles.rank, { backgroundColor: i === 0 ? colors.primary : colors.muted }]}>
              <Text style={[nearestStyles.rankText, { color: i === 0 ? "#fff" : colors.mutedForeground }]}>
                {i + 1}
              </Text>
            </View>
            <Text style={nearestStyles.typeIcon}>{typeIcon[spot.type] ?? "🅿️"}</Text>
            <View style={{ flex: 1 }}>
              <Text style={[nearestStyles.spotId, { color: colors.foreground }]}>{spot.id}</Text>
              <Text style={[nearestStyles.spotMeta, { color: colors.mutedForeground }]}>
                Zone {spot.zone} · Row {spot.row} · {spot.type}
              </Text>
            </View>
            <View style={[nearestStyles.distBadge, { backgroundColor: colors.secondary }]}>
              <Feather name="map-pin" size={10} color={colors.mutedForeground} />
              <Text style={[nearestStyles.distText, { color: colors.mutedForeground }]}>
                d={spot.distance}
              </Text>
            </View>
          </View>
        ))
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Parked Vehicles Panel — shows HashMap contents
// ---------------------------------------------------------------------------
function ParkedVehiclesPanel() {
  const { parkedVehiclesList } = useParkingContext();
  const colors = useColors();

  if (parkedVehiclesList.length === 0) return null;

  return (
    <View style={[nearestStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={nearestStyles.headerRow}>
        <View style={nearestStyles.titleRow}>
          <Feather name="database" size={14} color="#6366f1" />
          <Text style={[nearestStyles.title, { color: colors.foreground }]}>
            Parked Vehicles
          </Text>
        </View>
        <View style={[nearestStyles.badge, { backgroundColor: "#ede9fe" }]}>
          <Text style={[nearestStyles.badgeText, { color: "#4c1d95" }]}>HashMap</Text>
        </View>
      </View>
      <Text style={[nearestStyles.sub, { color: colors.mutedForeground }]}>
        Vehicle → Slot (O(1) lookup)
      </Text>
      {parkedVehiclesList.map(([vehicle, spotId], i) => (
        <View
          key={vehicle}
          style={[
            nearestStyles.row,
            { borderBottomColor: colors.border },
            i === parkedVehiclesList.length - 1 && { borderBottomWidth: 0 },
          ]}
        >
          <Feather name="key" size={13} color="#6366f1" style={{ marginRight: 8 }} />
          <Text style={[nearestStyles.spotId, { color: colors.foreground, flex: 1 }]}>
            {vehicle}
          </Text>
          <Text style={{ fontSize: 12, color: colors.mutedForeground, marginHorizontal: 6 }}>→</Text>
          <View style={[nearestStyles.distBadge, { backgroundColor: "#ede9fe" }]}>
            <Text style={[nearestStyles.distText, { color: "#4c1d95" }]}>{spotId}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Main Screen
// ---------------------------------------------------------------------------
export default function HomeScreen() {
  const colors = useColors();
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const {
    selectedGate,
    setSelectedGate,
    parkingVehicleCategory,
    setParkingVehicleCategory,
    parkVehicle,
    removeVehicle,
    getStatsForActiveCategory,
  } = useParkingContext();

  const [parkVehicleNum, setParkVehicleNum] = useState("");
  const [removeVehicleNum, setRemoveVehicleNum] = useState("");
  const [parkLoading, setParkLoading] = useState(false);
  const [removeLoading, setRemoveLoading] = useState(false);
  const [toast, setToast] = useState<{
    msg: string;
    type: "success" | "error" | "info";
    key: number;
  } | null>(null);
  const [gateOpen, setGateOpen] = useState(false);

  const stats = getStatsForActiveCategory();
  const toastKey = useRef(0);

  const showToast = useCallback(
    (msg: string, type: "success" | "error" | "info" = "success") => {
      toastKey.current += 1;
      setToast({ msg, type, key: toastKey.current });
    },
    []
  );

  const handlePark = async () => {
    const num = parkVehicleNum.trim().toUpperCase();
    if (!num) {
      showToast("Enter a vehicle number", "error");
      return;
    }
    setParkLoading(true);
    try {
      const res = await parkVehicle(num, selectedGate);
      if (res.success && res.spot) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        const kind =
          res.spot.type === "bike" ? "Bike" : res.spot.type === "premium" ? "Premium" : "Car";
        showToast(
          `${kind} · Spot ${res.spot.id} · Zone ${res.spot.zone}`,
          "success"
        );
        setParkVehicleNum("");
      } else {
        showToast(res.error ?? "Could not park vehicle", "error");
      }
    } finally {
      setParkLoading(false);
    }
  };

  const handleRemove = async () => {
    const num = removeVehicleNum.trim().toUpperCase();
    if (!num) {
      showToast("Enter a vehicle number", "error");
      return;
    }
    setRemoveLoading(true);
    try {
      const res = await removeVehicle(num);
      if (res.success) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showToast("Vehicle removed · Slot freed", "success");
        setRemoveVehicleNum("");
      } else {
        showToast(res.error ?? "Vehicle not found", "error");
      }
    } finally {
      setRemoveLoading(false);
    }
  };

  const topPad =
    Platform.OS === "web"
      ? windowWidth >= WEB_FRAME_BREAKPOINT
        ? 10
        : 64
      : insets.top;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: topPad + 8,
            paddingBottom:
              Platform.OS === "web" ? 100 : 100 + insets.bottom,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.logoRow}>
            <Image source={logoImg} style={styles.logoImg} resizeMode="contain" />
            <Text style={[styles.logo, { color: colors.foreground }]}>ParkPal</Text>
          </View>
          <TouchableOpacity
            style={[styles.gateBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => setGateOpen((v) => !v)}
            activeOpacity={0.8}
          >
            <Text style={[styles.gateBtnText, { color: colors.foreground }]}>
              {selectedGate}
            </Text>
            <Feather name="chevron-down" size={14} color={colors.mutedForeground} />
          </TouchableOpacity>
        </View>

        {gateOpen && (
          <View
            style={[
              styles.gateDropdown,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            {GATES.map((g) => (
              <TouchableOpacity
                key={g}
                style={[
                  styles.gateOption,
                  selectedGate === g && { backgroundColor: colors.primary + "18" },
                ]}
                onPress={() => {
                  setSelectedGate(g);
                  setGateOpen(false);
                }}
              >
                <Text
                  style={[
                    styles.gateOptionText,
                    {
                      color:
                        selectedGate === g ? colors.primary : colors.foreground,
                    },
                  ]}
                >
                  {g}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Park Vehicle — type first, then registration */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.cardTitleRow}>
            <Feather name="log-in" size={15} color={colors.primary} />
            <Text style={[styles.cardTitle, { color: colors.foreground }]}>
              Park Vehicle
            </Text>
          </View>
          <Text style={[styles.stepLabel, { color: colors.mutedForeground }]}>
            1 · Car or bike
          </Text>
          <View style={styles.vehicleTypeRow}>
            <TouchableOpacity
              style={[
                styles.vehicleTypeBtn,
                {
                  borderColor:
                    parkingVehicleCategory === "car" ? colors.primary : colors.border,
                  backgroundColor:
                    parkingVehicleCategory === "car"
                      ? colors.primary + "20"
                      : colors.background,
                },
              ]}
              onPress={() => {
                Haptics.selectionAsync();
                setParkingVehicleCategory("car");
              }}
              activeOpacity={0.85}
            >
              <Text style={styles.vehicleTypeEmoji}>🚗</Text>
              <Text style={[styles.vehicleTypeLabel, { color: colors.foreground }]}>
                Car
              </Text>
              <Text style={[styles.vehicleTypeSub, { color: colors.mutedForeground }]}>
                + premium
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.vehicleTypeBtn,
                {
                  borderColor:
                    parkingVehicleCategory === "bike" ? colors.primary : colors.border,
                  backgroundColor:
                    parkingVehicleCategory === "bike"
                      ? colors.primary + "20"
                      : colors.background,
                },
              ]}
              onPress={() => {
                Haptics.selectionAsync();
                setParkingVehicleCategory("bike");
              }}
              activeOpacity={0.85}
            >
              <Text style={styles.vehicleTypeEmoji}>🚲</Text>
              <Text style={[styles.vehicleTypeLabel, { color: colors.foreground }]}>
                Bike
              </Text>
              <Text style={[styles.vehicleTypeSub, { color: colors.mutedForeground }]}>
                two-wheeler
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={[styles.typeHint, { color: colors.mutedForeground }]}>
            Only matching bays are used (car includes premium slots).
          </Text>
          <Text style={[styles.stepLabel, { color: colors.mutedForeground, marginTop: 10 }]}>
            2 · Vehicle number
          </Text>
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
                color: colors.foreground,
              },
            ]}
            placeholder="Enter Vehicle Number (e.g. ABC-1234)"
            placeholderTextColor={colors.mutedForeground}
            value={parkVehicleNum}
            onChangeText={setParkVehicleNum}
            autoCapitalize="characters"
            returnKeyType="done"
            onSubmitEditing={handlePark}
          />
          <View style={styles.cardFooterRow}>
            <View
              style={[
                styles.gateTagBox,
                { backgroundColor: colors.background, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.gateTagText, { color: colors.foreground }]}>
                {selectedGate}
              </Text>
              <Feather name="chevron-down" size={12} color={colors.mutedForeground} />
            </View>
            <TouchableOpacity
              style={[styles.parkBtn, { backgroundColor: colors.primary }]}
              onPress={handlePark}
              activeOpacity={0.85}
              disabled={parkLoading}
            >
              {parkLoading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.parkBtnText}>Park</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Remove Vehicle */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.cardTitleRow}>
            <Feather name="log-out" size={15} color={colors.destructive} />
            <Text style={[styles.cardTitle, { color: colors.foreground }]}>
              Remove Vehicle
            </Text>
          </View>
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
                color: colors.foreground,
              },
            ]}
            placeholder="Enter Vehicle Number"
            placeholderTextColor={colors.mutedForeground}
            value={removeVehicleNum}
            onChangeText={setRemoveVehicleNum}
            autoCapitalize="characters"
            returnKeyType="done"
            onSubmitEditing={handleRemove}
          />
          <TouchableOpacity
            style={[styles.removeBtn, { backgroundColor: colors.destructive }]}
            onPress={handleRemove}
            activeOpacity={0.85}
            disabled={removeLoading}
          >
            {removeLoading ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.removeBtnText}>Remove Vehicle</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Nearest Slots — MinHeap output */}
        <NearestSlotsPanel />

        {/* BFS Path Navigation Map */}
        <PathNavigationMap />

        {/* Parked Vehicles — HashMap contents */}
        <ParkedVehiclesPanel />

        {/* Stats — for selected vehicle type */}
        <Text style={[styles.statsCaption, { color: colors.mutedForeground }]}>
          Bay counts for{" "}
          {parkingVehicleCategory === "bike" ? "bike" : "car & premium"} slots
        </Text>
        <View style={styles.statsRow}>
          <StatCard label="Total bays" value={stats.total} icon="🅿️" />
          <StatCard label="Available" value={stats.available} icon="✅" color={colors.available} />
        </View>
        <View style={[styles.statsRow, { marginTop: 8 }]}>
          <StatCard label="Occupied" value={stats.occupied} icon="🚫" color={colors.occupied} />
          <View style={[styles.legendCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.legendTitle, { color: colors.mutedForeground }]}>
              LEGEND
            </Text>
            {[
              { color: colors.available, label: "Available" },
              { color: colors.occupied, label: "Occupied" },
              { color: colors.allocated, label: "Allocated" },
            ].map(({ color: c, label }) => (
              <View key={label} style={styles.legendRow}>
                <View style={[styles.legendDot, { backgroundColor: c }]} />
                <Text style={[styles.legendLabel, { color: colors.mutedForeground }]}>
                  {label}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      {/* Find Slot Bar */}
      <View
        style={[
          styles.bottomBar,
          {
            backgroundColor: colors.card,
            borderTopColor: colors.border,
            paddingBottom:
              Platform.OS === "web" ? 34 : insets.bottom + 10,
          },
        ]}
      >
        <TouchableOpacity
          style={[styles.findSlotBtn, { backgroundColor: colors.header }]}
          activeOpacity={0.85}
          onPress={() => {
            Haptics.selectionAsync();
            showToast("Scanning via Min-Heap...", "info");
          }}
        >
          <Feather name="search" size={15} color="#fff" />
          <Text style={styles.findSlotText}>FIND SLOT</Text>
        </TouchableOpacity>
      </View>

      {toast && (
        <ToastMessage
          key={toast.key}
          message={toast.msg}
          type={toast.type}
          visible
        />
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const nearestStyles = StyleSheet.create({
  card: {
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
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  title: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  badge: {
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 10,
    fontFamily: "Inter_700Bold",
    letterSpacing: 0.5,
  },
  sub: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    marginBottom: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 8,
  },
  rank: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  rankText: {
    fontSize: 11,
    fontFamily: "Inter_700Bold",
  },
  typeIcon: {
    fontSize: 16,
  },
  spotId: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  spotMeta: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    marginTop: 1,
  },
  distBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  distText: {
    fontSize: 10,
    fontFamily: "Inter_600SemiBold",
  },
  empty: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    paddingVertical: 8,
  },
});

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  content: { gap: 12 },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
    paddingHorizontal: 16,
  },
  logoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  logoImg: {
    width: 42,
    height: 42,
    borderRadius: 10,
  },
  logo: {
    fontSize: 20,
    fontFamily: "Inter_700Bold",
  },
  gateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
  },
  gateBtnText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  gateDropdown: {
    borderRadius: 10,
    borderWidth: 1,
    overflow: "hidden",
    marginTop: -4,
    marginHorizontal: 16,
  },
  gateOption: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  gateOptionText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
  card: {
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    gap: 10,
    marginHorizontal: 16,
  },
  cardTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  cardTitle: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  stepLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.3,
    marginBottom: 8,
  },
  typeHint: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    marginTop: 8,
    lineHeight: 16,
  },
  vehicleTypeRow: {
    flexDirection: "row",
    gap: 10,
  },
  vehicleTypeBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 2,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: "center",
    gap: 2,
  },
  vehicleTypeEmoji: {
    fontSize: 26,
  },
  vehicleTypeLabel: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  vehicleTypeSub: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
  },
  statsCaption: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    marginHorizontal: 16,
    marginBottom: 8,
  },
  input: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  cardFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  gateTagBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  gateTagText: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
  parkBtn: {
    borderRadius: 8,
    paddingHorizontal: 24,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 80,
    minHeight: 40,
  },
  parkBtnText: {
    color: "#fff",
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  removeBtn: {
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  removeBtnText: {
    color: "#fff",
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  statsRow: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 16,
  },
  legendCard: {
    flex: 1,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    gap: 6,
  },
  legendTitle: {
    fontSize: 10,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  legendLabel: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  bottomBar: {
    borderTopWidth: 1,
    paddingTop: 10,
    paddingHorizontal: 16,
  },
  findSlotBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 10,
    paddingVertical: 14,
  },
  findSlotText: {
    color: "#fff",
    fontFamily: "Inter_700Bold",
    fontSize: 14,
    letterSpacing: 1.5,
  },
});
