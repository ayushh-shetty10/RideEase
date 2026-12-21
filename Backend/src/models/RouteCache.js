const mongoose = require("mongoose");

const routeCacheSchema = new mongoose.Schema({
    routeKey: {
        type: String,
        required: true,
        unique: true
    },
    geometry: {
        type: {
            type: String,
            enum: ["LineString"],
            required: true
        },
        coordinates: {
            type: [[Number]],
            required: true
        }
    },
    distanceMeters: {
        type: Number,
        required: true,
        min: 0
    },
    durationSeconds: {
        type: Number,
        required: true,
        min: 0
    },
    provider: {
        type: String,
        enum: ["osrm", "mock"],
        required: true
    }
}, { timestamps: true });

module.exports = mongoose.model("RouteCache", routeCacheSchema);
