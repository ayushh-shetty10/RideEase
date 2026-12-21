const Student = require("../models/Student");

const profileFields = "name usn email gender genderConnectionPreference createdAt";

const getProfile = async (req, res) => {
    try {
        const student = await Student.findById(req.studentId)
            .select(`${profileFields} accountStatus mustChangePassword`);
        if (!student || student.accountStatus === "pending") {
            return res.status(404).json({ message: "Student account was not found." });
        }
        if (student.mustChangePassword) {
            return res.status(403).json({ message: "Change your temporary password before viewing your profile." });
        }

        return res.json({
            profile: {
                name: student.name,
                usn: student.usn,
                email: student.email,
                gender: student.gender,
                genderConnectionPreference: student.genderConnectionPreference,
                createdAt: student.createdAt
            }
        });
    } catch (error) {
        console.error("Loading profile failed:", error.message);
        return res.status(500).json({ message: "Profile could not be loaded." });
    }
};

const updateProfile = async (req, res) => {
    const { name } = req.body || {};
    if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 80) {
        return res.status(400).json({ message: "Name must be between 2 and 80 characters." });
    }

    try {
        const student = await Student.findById(req.studentId);
        if (!student || student.accountStatus === "pending") {
            return res.status(404).json({ message: "Student account was not found." });
        }
        if (student.mustChangePassword) {
            return res.status(403).json({ message: "Change your temporary password before updating your profile." });
        }

        student.name = name.trim();
        await student.save();
        return res.json({
            message: "Profile updated successfully.",
            profile: {
                name: student.name,
                usn: student.usn,
                email: student.email,
                gender: student.gender,
                genderConnectionPreference: student.genderConnectionPreference,
                createdAt: student.createdAt
            }
        });
    } catch (error) {
        console.error("Updating profile failed:", error.message);
        return res.status(500).json({ message: "Profile could not be updated." });
    }
};

const updatePreferences = async (req, res) => {
    const { gender, genderConnectionPreference } = req.body || {};
    if (!["male", "female"].includes(gender)) {
        return res.status(400).json({ message: "Choose male or female for your profile gender." });
    }
    if (!["same_gender", "any_gender"].includes(genderConnectionPreference)) {
        return res.status(400).json({ message: "Choose a valid gender connection preference." });
    }

    try {
        const student = await Student.findById(req.studentId);
        if (!student || student.accountStatus === "pending") {
            return res.status(404).json({ message: "Student account was not found." });
        }
        if (student.mustChangePassword) {
            return res.status(403).json({ message: "Change your temporary password before updating your preferences." });
        }

        student.gender = gender;
        student.genderConnectionPreference = genderConnectionPreference;
        await student.save();
        return res.json({
            message: "Connection preferences updated successfully.",
            preferences: {
                gender: student.gender,
                genderConnectionPreference: student.genderConnectionPreference
            }
        });
    } catch (error) {
        console.error("Updating connection preferences failed:", error.message);
        return res.status(500).json({ message: "Connection preferences could not be updated." });
    }
};

module.exports = { getProfile, updateProfile, updatePreferences };
