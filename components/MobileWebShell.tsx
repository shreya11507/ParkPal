import React from "react";
import {
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";

/** Breakpoint: show centered “device” frame with rounded corners (Netlify / desktop browsers). */
export const WEB_FRAME_BREAKPOINT = 540;

const PHONE_MAX_WIDTH = 430;

/**
 * On web, wraps the app in a centered phone-width column with optional framed chrome
 * so Netlify links look like a mobile app template on large screens.
 */
export function MobileWebShell({ children }: { children: React.ReactNode }) {
  if (Platform.OS !== "web") {
    return <>{children}</>;
  }

  const { width, height } = useWindowDimensions();
  const framed = width >= WEB_FRAME_BREAKPOINT;

  return (
    <View style={[styles.outer, !framed && styles.outerFlush]}>
      <View
        style={[
          styles.phone,
          framed ? styles.phoneFramed : styles.phoneFull,
          framed && {
            maxHeight: Math.min(height - 28, 900),
          },
        ]}
      >
        {framed ? (
          <View style={styles.islandRow} pointerEvents="none">
            <View style={styles.dynamicIsland} />
          </View>
        ) : null}
        <View style={styles.flexFill}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    width: "100%",
    minHeight: "100vh" as unknown as number,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#2a2a2e",
    paddingVertical: 14,
    paddingHorizontal: 10,
  },
  outerFlush: {
    paddingVertical: 0,
    paddingHorizontal: 0,
    justifyContent: "flex-start",
  },
  phone: {
    flex: 1,
    width: "100%",
    maxWidth: PHONE_MAX_WIDTH,
    alignSelf: "center",
    backgroundColor: "#f5f0e8",
    overflow: "hidden",
  },
  phoneFramed: {
    borderRadius: 38,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.42,
    shadowRadius: 28,
    elevation: 20,
  },
  phoneFull: {
    borderRadius: 0,
    maxWidth: PHONE_MAX_WIDTH,
  },
  islandRow: {
    paddingTop: 10,
    paddingBottom: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  dynamicIsland: {
    width: 112,
    height: 32,
    borderRadius: 20,
    backgroundColor: "#0c0c0e",
  },
  flexFill: {
    flex: 1,
    minHeight: 0,
  },
});
