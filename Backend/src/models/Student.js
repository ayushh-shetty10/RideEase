const mongoose = require("mongoose");

const studentSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 80
    },
    usn: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        uppercase: true,
        minlength: 6,
        maxlength: 20
    },
    email: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true,
        maxlength: 254
    },
    password: {
        type: String,
        required: true,
        select: false
    },
    accountStatus: {
        type: String,
        enum: ["pending", "active"],
        default: "active"
    },
    registrationAttemptId: {
        type: String,
        select: false
    },
    mustChangePassword: {
        type: Boolean,
        default: false
    },
    credentialExpiresAt: {
        type: Date,
        default: null
    },
    gender: {
        type: String,
        enum: ["male", "female", null],
        default: null
    },
    genderConnectionPreference: {
        type: String,
        enum: ["same_gender", "any_gender"],
        default: "any_gender"
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model("Student", studentSchema);
