const mongoose = require("mongoose");

const geocodeCacheSchema = new mongoose.Schema({
    normalizedQuery: {
        type: String,
        required: true
    },
    displayQuery: {
        type: String,
        required: true
    },
    displayName: {
        type: String
    },
    coordinates: {
        type: [Number],
        required: true,
        validate: {
            validator: (coordinates) => coordinates.length === 2 &&
                coordinates.every((coordinate) => Number.isFinite(coordinate)),
            message: "Coordinates must be [longitude, latitude]."
        }
    },
    provider: {
        type: String,
        enum: ["nominatim", "mock"],
        required: true
    }
}, { timestamps: true });

geocodeCacheSchema.index({ normalizedQuery: 1, provider: 1 }, { unique: true });

module.exports = mongoose.model("GeocodeCache", geocodeCacheSchema);
