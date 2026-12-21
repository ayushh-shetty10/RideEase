const mongoose = require("mongoose");

const joinRequestSchema = new mongoose.Schema({
    ride: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Ride",
        required: true
    },
    student: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Student",
        required: true
    },
    status: {
        type: String,
        enum: ["Pending", "Accepted", "Rejected", "Cancelled"],
        default: "Pending"
    },
    respondedAt: Date,
    respondedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Student"
    },
    requestedPickupName: { type: String, trim: true, maxlength: 120, default: "" },
    requestedPickupCoordinates: { type: [Number], default: undefined },
    requestedDropOffName: { type: String, trim: true, maxlength: 120, default: "" },
    requestedDropOffCoordinates: { type: [Number], default: undefined },
    requestedDropOffType: {
        type: String,
        enum: ["final", "middle", ""],
        default: ""
    },
    requestedDropOffDistanceMeters: { type: Number, min: 0 },
    provisionalFareShare: { type: Number, min: 0 },
    leftAt: Date
}, { timestamps: true });

joinRequestSchema.index({ ride: 1, student: 1, status: 1 });
joinRequestSchema.index(
    { ride: 1, student: 1 },
    { unique: true, partialFilterExpression: { status: { $in: ["Pending", "Accepted"] } } }
);
joinRequestSchema.index({ student: 1, status: 1, createdAt: -1 });
joinRequestSchema.index({ ride: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model("JoinRequest", joinRequestSchema);
