/**
 * Node.js Express Bridge for Smart Parking Allocation
 * Routes frontend requests to JavaScript backend
 */

const express = require("express");
const ParkingBackend = require("./ParkingBackend");

const app = express();
app.use(express.json());

// Initialize backend
const parkingBackend = new ParkingBackend();

// Enable CORS for frontend
app.use((req, res, next) => {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS, PUT, DELETE");
    res.header("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") {
        res.sendStatus(200);
    } else {
        next();
    }
});

/**
 * POST /park
 * Input: { vehicle: "TN01", gate: "gate1" | "gate2" }
 * Output: { success, slotId, distance, x, y } or { success: false, error }
 */
app.post("/park", (req, res) => {
    try {
        const { vehicle, gate } = req.body;
        if (!vehicle || !gate) {
            return res.json({ success: false, error: "Missing vehicle or gate parameter" });
        }
        const result = parkingBackend.parkVehicle(vehicle, gate);
        res.json(result);
    } catch (error) {
        console.error("Park error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});

/**
 * POST /remove
 * Input: { vehicle: "TN01" }
 * Output: { success, slotId } or { success: false, error }
 */
app.post("/remove", (req, res) => {
    try {
        const { vehicle } = req.body;
        if (!vehicle) {
            return res.json({ success: false, error: "Missing vehicle parameter" });
        }
        const result = parkingBackend.removeVehicle(vehicle);
        res.json(result);
    } catch (error) {
        console.error("Remove error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});

/**
 * GET /status
 * Output: { totalSlots, parkedVehicles, availableSlots }
 */
app.get("/status", (req, res) => {
    try {
        const totalSlots = parkingBackend.allSlots.length;
        const parkedVehicles = parkingBackend.vehicleMap.size;
        const availableSlots = totalSlots - parkedVehicles;
        res.json({ totalSlots, parkedVehicles, availableSlots });
    } catch (error) {
        console.error("Status error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});

/**
 * GET /parked
 * Output: Array of [vehicleNumber, slotId]
 */
app.get("/parked", (req, res) => {
    try {
        const parked = Array.from(parkingBackend.vehicleMap.entries());
        res.json(parked);
    } catch (error) {
        console.error("Parked list error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});

const PORT = process.env.PARKING_PORT || 3001;
app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚗 Smart Parking Backend running on port ${PORT}`);
    console.log(`Total parking slots: ${parkingBackend.allSlots.length}`);
});
