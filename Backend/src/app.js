const express = require("express");
const authRoutes = require("./routes/authRoutes");
const profileRoutes = require("./routes/profileRoutes");
const rideRoutes = require("./routes/rideRoutes");
const joinRequestRoutes = require("./routes/joinRequestRoutes");
const demandRoutes = require("./routes/demandRoutes");
const locationRoutes = require("./routes/locationRoutes");
const notificationRoutes = require("./routes/notificationRoutes");

const app = express();

app.use(express.json({ limit: "10kb" }));
app.use("/api/auth", authRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/rides", rideRoutes);
app.use("/api/join-requests", joinRequestRoutes);
app.use("/api/demand", demandRoutes);
app.use("/api/locations", locationRoutes);
app.use("/api/notifications", notificationRoutes);

module.exports = app;