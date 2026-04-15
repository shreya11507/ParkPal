#include <iostream>
#include <queue>
#include <unordered_map>
#include <unordered_set>
#include <vector>
#include <cmath>
#include <string>
#include <iomanip>

using namespace std;

// Parking slot structure with latitude and longitude
struct ParkingSlot {
    int slotId;
    double latitude;
    double longitude;
    
    ParkingSlot() : slotId(-1), latitude(0.0), longitude(0.0) {}
    ParkingSlot(int id, double lat, double lon) : slotId(id), latitude(lat), longitude(lon) {}
};

// Distance and slot pair for heap
struct HeapNode {
    double distance;
    ParkingSlot slot;
    
    HeapNode(double dist, const ParkingSlot& s) : distance(dist), slot(s) {}
    
    // For min-heap (smaller distance has higher priority)
    bool operator>(const HeapNode& other) const {
        return distance > other.distance;
    }
};

// Gate structure with latitude and longitude
struct Gate {
    double latitude;
    double longitude;
    
    Gate(double lat, double lon) : latitude(lat), longitude(lon) {}
};

// Calculate Euclidean distance using latitude and longitude
double calculateDistance(double lat1, double lon1, double lat2, double lon2) {
    double dlat = lat2 - lat1;
    double dlon = lon2 - lon1;
    return sqrt(dlat * dlat + dlon * dlon);
}

// Global parking data
vector<ParkingSlot> allSlots;
unordered_map<string, int> vehicleMap;  // vehicleNumber -> slotId
unordered_set<int> occupiedSlots;       // Track occupied slot IDs

// Gate locations (latitude, longitude)
// Gate 1: Top-left area - 28.6139° N, 77.2090° E (Delhi, India area)
// Gate 2: Bottom-right area - 28.6100° N, 77.2080° E (nearby)
Gate gate1(28.6139, 77.2090);
Gate gate2(28.6100, 77.2080);

priority_queue<HeapNode, vector<HeapNode>, greater<HeapNode>> gate1Heap;
priority_queue<HeapNode, vector<HeapNode>, greater<HeapNode>> gate2Heap;

// Initialize parking slots with latitude and longitude
void initializeSlots() {
    // Create 50 parking slots with latitude/longitude coordinates
    // Base latitude: 28.6139, Base longitude: 77.2090
    // Each slot offset by a small increment
    
    double baseLat = 28.6139;
    double baseLon = 77.2090;
    double latIncrement = 0.0001;  // ~10 meters
    double lonIncrement = 0.0001;  // ~10 meters
    
    for (int i = 0; i < 50; i++) {
        int row = i / 10;
        int col = i % 10;
        
        // Calculate latitude and longitude based on grid position
        double latitude = baseLat - (row * latIncrement);    // Decrease latitude going down
        double longitude = baseLon + (col * lonIncrement);   // Increase longitude going right
        
        allSlots.push_back(ParkingSlot(i, latitude, longitude));
    }
}

// Populate heaps with available slots
void populateHeaps() {
    for (const auto& slot : allSlots) {
        double dist1 = calculateDistance(gate1.latitude, gate1.longitude, slot.latitude, slot.longitude);
        double dist2 = calculateDistance(gate2.latitude, gate2.longitude, slot.latitude, slot.longitude);
        
        gate1Heap.push(HeapNode(dist1, slot));
        gate2Heap.push(HeapNode(dist2, slot));
    }
}

// Park a vehicle
void parkVehicle(const string& vehicleNumber, const string& gate) {
    // Check if already parked
    if (vehicleMap.find(vehicleNumber) != vehicleMap.end()) {
        cout << "{\"success\": false, \"error\": \"Vehicle already parked\"}" << endl;
        return;
    }
    
    priority_queue<HeapNode, vector<HeapNode>, greater<HeapNode>>& selectedHeap = 
        (gate == "gate1") ? gate1Heap : gate2Heap;
    
    if (selectedHeap.empty()) {
        cout << "{\"success\": false, \"error\": \"No available parking slots\"}" << endl;
        return;
    }
    
    // Get nearest available slot (skip occupied ones)
    HeapNode nearest{0, ParkingSlot()};
    bool found = false;
    
    vector<HeapNode> tempNodes;
    while (!selectedHeap.empty()) {
        HeapNode candidate = selectedHeap.top();
        selectedHeap.pop();
        
        if (occupiedSlots.find(candidate.slot.slotId) == occupiedSlots.end()) {
            nearest = candidate;
            found = true;
            break;
        }
        tempNodes.push_back(candidate);
    }
    
    // Put back the nodes that were skipped
    for (const auto& node : tempNodes) {
        selectedHeap.push(node);
    }
    
    if (!found) {
        cout << "{\"success\": false, \"error\": \"No available parking slots\"}" << endl;
        return;
    }
    
    int slotId = nearest.slot.slotId;
    double distance = nearest.distance;
    
    // Register vehicle
    vehicleMap[vehicleNumber] = slotId;
    
    // Mark slot as occupied
    occupiedSlots.insert(slotId);
    
    // Output success response with latitude and longitude
    cout << "{\"success\": true, \"vehicle\": \"" << vehicleNumber 
         << "\", \"slotId\": " << slotId 
         << ", \"distance\": " << fixed << setprecision(4) << distance
         << ", \"latitude\": " << nearest.slot.latitude 
         << ", \"longitude\": " << nearest.slot.longitude << "}" << endl;
}

// Remove a vehicle
void removeVehicle(const string& vehicleNumber) {
    auto it = vehicleMap.find(vehicleNumber);
    
    if (it == vehicleMap.end()) {
        cout << "{\"success\": false, \"error\": \"Vehicle not found\"}" << endl;
        return;
    }
    
    int slotId = it->second;
    vehicleMap.erase(it);
    
    // Mark slot as available
    occupiedSlots.erase(slotId);
    
    // Find the freed slot
    ParkingSlot freedSlot;
    for (const auto& slot : allSlots) {
        if (slot.slotId == slotId) {
            freedSlot = slot;
            break;
        }
    }
    
    // Reinsert into both heaps using latitude/longitude
    double dist1 = calculateDistance(gate1.latitude, gate1.longitude, freedSlot.latitude, freedSlot.longitude);
    double dist2 = calculateDistance(gate2.latitude, gate2.longitude, freedSlot.latitude, freedSlot.longitude);
    
    gate1Heap.push(HeapNode(dist1, freedSlot));
    gate2Heap.push(HeapNode(dist2, freedSlot));
    
    cout << "{\"success\": true, \"vehicle\": \"" << vehicleNumber 
         << "\", \"slotId\": " << slotId << "}" << endl;
}

// Main entry point
int main(int argc, char* argv[]) {
    initializeSlots();
    populateHeaps();
    
    if (argc < 2) {
        cout << "{\"error\": \"Missing command\"}" << endl;
        return 1;
    }
    
    string command = argv[1];
    
    if (command == "park" && argc >= 4) {
        string vehicleNumber = argv[2];
        string gate = argv[3];
        parkVehicle(vehicleNumber, gate);
    } 
    else if (command == "remove" && argc >= 3) {
        string vehicleNumber = argv[2];
        removeVehicle(vehicleNumber);
    }
    else {
        cout << "{\"error\": \"Invalid command\"}" << endl;
        return 1;
    }
    
    return 0;
}
