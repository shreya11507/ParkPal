/**
 * ParkingBackend - Pure JavaScript implementation of Smart Parking Allocation
 * Implements: Min-Heap + Hash Table
 */

class ParkingSlot {
    constructor(slotId, x, y) {
        this.slotId = slotId;
        this.x = x;
        this.y = y;
    }
}

class MinHeap {
    constructor() {
        this.heap = [];
    }

    push(node) {
        this.heap.push(node);
        this._bubbleUp(this.heap.length - 1);
    }

    pop() {
        if (this.heap.length === 0) return null;
        if (this.heap.length === 1) return this.heap.pop();

        const min = this.heap[0];
        this.heap[0] = this.heap.pop();
        this._siftDown(0);
        return min;
    }

    isEmpty() {
        return this.heap.length === 0;
    }

    _bubbleUp(idx) {
        while (idx > 0) {
            const parentIdx = Math.floor((idx - 1) / 2);
            if (this.heap[parentIdx].distance <= this.heap[idx].distance) break;
            [this.heap[parentIdx], this.heap[idx]] = [this.heap[idx], this.heap[parentIdx]];
            idx = parentIdx;
        }
    }

    _siftDown(idx) {
        const n = this.heap.length;
        while (true) {
            let smallest = idx;
            const left = 2 * idx + 1;
            const right = 2 * idx + 2;

            if (left < n && this.heap[left].distance < this.heap[smallest].distance) {
                smallest = left;
            }
            if (right < n && this.heap[right].distance < this.heap[smallest].distance) {
                smallest = right;
            }
            if (smallest === idx) break;

            [this.heap[smallest], this.heap[idx]] = [this.heap[idx], this.heap[smallest]];
            idx = smallest;
        }
    }
}

class ParkingBackend {
    constructor() {
        // Gate coordinates
        this.gate1 = { x: 0.0, y: 0.0 };
        this.gate2 = { x: 100.0, y: 100.0 };

        // All parking slots
        this.allSlots = [];
        this.initializeSlots();

        // Vehicle -> SlotId mapping (Hash Table)
        this.vehicleMap = new Map();

        // Min heaps for each gate
        this.gate1Heap = new MinHeap();
        this.gate2Heap = new MinHeap();
        this.populateHeaps();
    }

    initializeSlots() {
        // Create 50 parking slots with 2D coordinates
        for (let i = 0; i < 50; i++) {
            const x = (i % 10) * 10.0;
            const y = Math.floor(i / 10) * 25.0;
            this.allSlots.push(new ParkingSlot(i, x, y));
        }
    }

    calculateDistance(x1, y1, x2, y2) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        return Math.sqrt(dx * dx + dy * dy);
    }

    populateHeaps() {
        for (const slot of this.allSlots) {
            const dist1 = this.calculateDistance(this.gate1.x, this.gate1.y, slot.x, slot.y);
            const dist2 = this.calculateDistance(this.gate2.x, this.gate2.y, slot.x, slot.y);

            this.gate1Heap.push({ distance: dist1, slot });
            this.gate2Heap.push({ distance: dist2, slot });
        }
    }

    parkVehicle(vehicleNumber, gate) {
        // Check if already parked
        if (this.vehicleMap.has(vehicleNumber)) {
            return { success: false, error: "Vehicle already parked" };
        }

        const selectedHeap = gate === "gate1" ? this.gate1Heap : this.gate2Heap;

        if (selectedHeap.isEmpty()) {
            return { success: false, error: "No available parking slots" };
        }

        // Get nearest slot
        const nearest = selectedHeap.pop();
        const slotId = nearest.slot.slotId;
        const distance = nearest.distance;

        // Register vehicle in HashMap
        this.vehicleMap.set(vehicleNumber, slotId);

        return {
            success: true,
            vehicle: vehicleNumber,
            slotId,
            distance: parseFloat(distance.toFixed(2)),
            x: nearest.slot.x,
            y: nearest.slot.y,
        };
    }

    removeVehicle(vehicleNumber) {
        if (!this.vehicleMap.has(vehicleNumber)) {
            return { success: false, error: "Vehicle not found" };
        }

        const slotId = this.vehicleMap.get(vehicleNumber);
        this.vehicleMap.delete(vehicleNumber);

        // Find the freed slot
        const freedSlot = this.allSlots.find((s) => s.slotId === slotId);
        if (!freedSlot) {
            return { success: false, error: "Slot not found" };
        }

        // Reinsert into both heaps
        const dist1 = this.calculateDistance(this.gate1.x, this.gate1.y, freedSlot.x, freedSlot.y);
        const dist2 = this.calculateDistance(this.gate2.x, this.gate2.y, freedSlot.x, freedSlot.y);

        this.gate1Heap.push({ distance: dist1, slot: freedSlot });
        this.gate2Heap.push({ distance: dist2, slot: freedSlot });

        return {
            success: true,
            vehicle: vehicleNumber,
            slotId,
        };
    }
}

module.exports = ParkingBackend;
