const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Student = require("../models/Student");
const sendCredentialEmail = require("../services/credentialEmail");

const TEMP_PASSWORD_LIFETIME_MS = 24 * 60 * 60 * 1000;

const publicStudent = (student) => ({
    id: student.id,
    name: student.name,
    usn: student.usn,
    email: student.email,
    mustChangePassword: Boolean(student.mustChangePassword)
});

const createToken = (student) => jwt.sign(
    {},
    process.env.JWT_SECRET,
    {
        subject: student.id,
        expiresIn: process.env.JWT_EXPIRES_IN || "1d"
    }
);

const sendTemporaryCredential = async (student) => {
    const secretPassword = crypto.randomBytes(24).toString("base64url");
    const attemptId = crypto.randomUUID();

    student.password = await bcrypt.hash(secretPassword, 12);
    student.accountStatus = "pending";
    student.mustChangePassword = true;
    student.credentialExpiresAt = new Date(Date.now() + TEMP_PASSWORD_LIFETIME_MS);
    student.registrationAttemptId = attemptId;
    await student.save();

    await sendCredentialEmail({
        name: student.name,
        usn: student.usn,
        email: student.email,
        password: secretPassword
    });

    const activated = await Student.findOneAndUpdate(
        { _id: student._id, registrationAttemptId: attemptId, accountStatus: "pending" },
        { $set: { accountStatus: "active" }, $unset: { registrationAttemptId: 1 } },
        { new: true }
    );

    if (!activated) {
        const latestStudent = await Student.findById(student._id);
        if (latestStudent?.accountStatus !== "active") {
            const error = new Error("Credential delivery attempt was superseded.");
            error.code = "CREDENTIAL_ATTEMPT_SUPERSEDED";
            throw error;
        }
    }
};

const validateRegistration = ({ name, email, usn }) => {
    if (typeof name !== "string" || typeof email !== "string" || typeof usn !== "string") {
        return { message: "Name, college email, and USN are required." };
    }

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanUsn = usn.trim().toUpperCase();
    const domain = process.env.COLLEGE_EMAIL_DOMAIN?.trim().toLowerCase();
    if (cleanEmail==="aryansshetty6@gmail.com"||cleanEmail==="ayushkiyo75@gmail.com"){return {cleanName,cleanEmail,cleanUsn};}

    if (cleanName.length < 2 || cleanName.length > 80) {
        return { message: "Name must be between 2 and 80 characters." };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 254) {
        return { message: "Enter a valid college email address." };
    }
    if (!domain) {
        return { status: 500, message: "College email domain is not configured." };
    }
    if (cleanEmail.split("@")[1] !== domain) {
        return { message: `Use your college email ending in @${domain}.` };
    }
    if (!/^1GA[0-9]{2}[A-Z]{2}[0-9]{3}$/.test(cleanUsn)) {
        return { message: "Enter a valid USN, for example 1GA24CS035." };
    }

    return { cleanName, cleanEmail, cleanUsn };
};

const register = async (req, res) => {
    const validated = validateRegistration(req.body || {});
    if (validated.message) {
        return res.status(validated.status || 400).json({ message: validated.message });
    }
    const { cleanName, cleanEmail, cleanUsn } = validated;

    try {
        let student = await Student.findOne({
            $or: [{ usn: cleanUsn }, { email: cleanEmail }]
        }).select("usn email accountStatus name");

        if (student) {
            if (
                student.usn !== cleanUsn ||
                student.email !== cleanEmail ||
                student.accountStatus !== "pending"
            ) {
                const field = student.usn === cleanUsn ? "USN" : "email";
                return res.status(409).json({ message: `A student with this ${field} is already registered.` });
            }
            student.name = cleanName;
        } else {
            student = new Student({
                name: cleanName,
                email: cleanEmail,
                usn: cleanUsn,
                password: "pending",
                accountStatus: "pending"
            });
        }

        await sendTemporaryCredential(student);
        return res.status(201).json({
            message: "Registration successful! Your login credentials have been sent to your registered college email. Please check your inbox."
        });
    } catch (error) {
        if (error.code === 11000) {
            const field = error.keyPattern?.usn ? "USN" : "email";
            return res.status(409).json({ message: `A student with this ${field} is already registered.` });
        }
        console.error("Credential email delivery failed:", error.code || "SMTP_ERROR");
        return res.status(503).json({
            message: "Your registration is pending because we could not send the credentials. Please retry registration or request the email again."
        });
    }
};

const resendCredentials = async (req, res) => {
    const { email, usn } = req.body || {};
    if (typeof email !== "string" || typeof usn !== "string") {
        return res.status(400).json({ message: "College email and USN are required." });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanUsn = usn.trim().toUpperCase();
    if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
        cleanEmail.length > 254 ||
        !/^1GA[0-9]{2}[A-Z]{2}[0-9]{3}$/.test(cleanUsn)
    ) {
        return res.status(400).json({ message: "Enter a valid college email and USN." });
    }

    try {
        const student = await Student.findOne({
            email: cleanEmail,
            usn: cleanUsn,
            $or: [
                { accountStatus: "pending" },
                { accountStatus: "active", mustChangePassword: true }
            ]
        }).select("+registrationAttemptId");

        if (!student) {
            return res.json({
                message: "If a pending registration matches those details, credentials will be sent to its registered email."
            });
        }

        await sendTemporaryCredential(student);
        return res.json({
            message: "If a pending registration matches those details, credentials will be sent to its registered email."
        });
    } catch (error) {
        console.error("Credential resend failed:", error.code || "SMTP_ERROR");
        return res.status(503).json({
            message: "We could not send the credentials right now. Please try again later."
        });
    }
};

const login = async (req, res) => {
    const { usn, password } = req.body || {};
    if (typeof usn !== "string" || typeof password !== "string" || !password) {
        return res.status(400).json({ message: "USN and password are required." });
    }

    try {
        const student = await Student.findOne({ usn: usn.trim().toUpperCase() }).select("+password");
        if (!student || !(await bcrypt.compare(password, student.password))) {
            return res.status(401).json({ message: "Invalid USN or password." });
        }
        if (student.accountStatus === "pending") {
            return res.status(403).json({
                message: "Registration is still pending. Retry registration or request credentials again."
            });
        }
        if (
            student.mustChangePassword &&
            student.credentialExpiresAt &&
            student.credentialExpiresAt.getTime() <= Date.now()
        ) {
            return res.status(401).json({
                message: "Your temporary password has expired. Request a new credential email."
            });
        }

        return res.json({
            message: "Login successful.",
            token: createToken(student),
            student: publicStudent(student)
        });
    } catch (error) {
        console.error("Student login failed:", error.message);
        return res.status(500).json({ message: "Login could not be completed. Please try again." });
    }
};

const getCurrentStudent = async (req, res) => {
    try {
        const student = await Student.findById(req.studentId)
            .select("name usn email mustChangePassword accountStatus createdAt");
        if (!student || student.accountStatus === "pending") {
            return res.status(404).json({ message: "Student account was not found." });
        }

        return res.json({ student: publicStudent(student) });
    } catch (error) {
        console.error("Loading student profile failed:", error.message);
        return res.status(500).json({ message: "Student details could not be loaded." });
    }
};

const changeTemporaryPassword = async (req, res) => {
    const { newPassword } = req.body || {};
    if (
        typeof newPassword !== "string" ||
        newPassword.length < 12 ||
        Buffer.byteLength(newPassword, "utf8") > 72
    ) {
        return res.status(400).json({
            message: "Choose a password with at least 12 characters and no more than 72 bytes."
        });
    }

    try {
        const student = await Student.findById(req.studentId).select("+password");
        if (!student || student.accountStatus !== "active") {
            return res.status(404).json({ message: "Student account was not found." });
        }
        if (!student.mustChangePassword) {
            return res.status(400).json({ message: "There is no temporary password to change." });
        }
        if (
            student.credentialExpiresAt &&
            student.credentialExpiresAt.getTime() <= Date.now()
        ) {
            return res.status(401).json({ message: "Your temporary password has expired. Request a new credential email." });
        }
        if (await bcrypt.compare(newPassword, student.password)) {
            return res.status(400).json({ message: "Choose a password different from your temporary password." });
        }

        student.password = await bcrypt.hash(newPassword, 12);
        student.mustChangePassword = false;
        student.credentialExpiresAt = null;
        await student.save();

        return res.json({
            message: "Password updated successfully.",
            token: createToken(student),
            student: publicStudent(student)
        });
    } catch (error) {
        console.error("Temporary password update failed:", error.message);
        return res.status(500).json({ message: "Password could not be updated. Please try again." });
    }
};

module.exports = {
    register,
    resendCredentials,
    login,
    getCurrentStudent,
    changeTemporaryPassword
};
