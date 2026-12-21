const mongoose = require("mongoose");

const ridePassengerSchema = new mongoose.Schema({
    student: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Student",
        required: true
    },
    joinedAt: {
        type: Date,
        default: Date.now
    },
    dropOffName: { type: String, trim: true, maxlength: 120, default: "" },
    dropOffCoordinates: {
        type: [Number],
        validate: {
            validator: (coordinates) => !coordinates?.length || (
                coordinates.length === 2 &&
                coordinates.every((coordinate) => Number.isFinite(coordinate))
            ),
            message: "Drop-off coordinates must be [longitude, latitude]."
        },
        default: undefined
    },
    dropOffType: {
        type: String,
        enum: ["final", "middle", ""],
        default: ""
    },
    dropOffDistanceMeters: { type: Number, min: 0 },
    fareShareEstimate: { type: Number, min: 0 },
    fareShareActual: { type: Number, min: 0 }
}, { _id: false });

const rideSchema = new mongoose.Schema({
    source: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 120
    },
    destination: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 120
    },
    departureAt: {
        type: Date,
        required: true
    },
    passengerCapacity: {
        type: Number,
        required: true,
        min: 1,
        max: 4,
        validate: {
            validator: Number.isInteger,
            message: "Passenger capacity must be a whole number."
        }
    },
    notes: {
        type: String,
        trim: true,
        maxlength: 500,
        default: ""
    },
    genderPreference: {
        type: String,
        enum: ["same_gender", "any_gender"],
        required: true
    },
    status: {
        type: String,
        enum: ["Open", "Full", "Cancelled", "Completed"],
        default: "Open"
    },
    creator: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Student",
        required: true
    },
    passengers: {
        type: [ridePassengerSchema],
        default: []
    },
    filledAt: {
        type: Date,
        default: null
    },
    sourceCoordinates: {
        type: [Number],
        validate: {
            validator: (coordinates) => coordinates.length === 0 || (
                coordinates.length === 2 &&
                coordinates.every((coordinate) => Number.isFinite(coordinate))
            ),
            message: "Source coordinates must be [longitude, latitude]."
        }
    },
    destinationCoordinates: {
        type: [Number],
        validate: {
            validator: (coordinates) => coordinates.length === 0 || (
                coordinates.length === 2 &&
                coordinates.every((coordinate) => Number.isFinite(coordinate))
            ),
            message: "Destination coordinates must be [longitude, latitude]."
        }
    },
    sourceMatchedLocation: String,
    destinationMatchedLocation: String,
    routeGeometry: {
        type: {
            type: String,
            enum: ["LineString"]
        },
        coordinates: {
            type: [[Number]],
            default: undefined
        }
    },
    routeDistanceMeters: {
        type: Number,
        min: 0
    },
    routeDurationSeconds: {
        type: Number,
        min: 0
    },
    routeCalculatedAt: Date,
    routeCacheKey: String,
    routeProvider: {
        type: String,
        enum: ["osrm", "mock"]
    },
    vehicleCategory: {
        type: String,
        enum: ["economy_cab", "next_cab", "auto"],
        default: "economy_cab"
    },
    actualFareTotal: { type: Number, min: 0, default: null },
    actualFareUpdatedAt: Date,
    cancelledAt: { type: Date, default: null }
}, { timestamps: true });

rideSchema.index({ status: 1, departureAt: 1 });
rideSchema.index({ creator: 1, departureAt: -1 });

module.exports = mongoose.model("Ride", rideSchema);
