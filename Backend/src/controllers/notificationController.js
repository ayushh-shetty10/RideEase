const Ride = require("../models/Ride");
const JoinRequest = require("../models/JoinRequest");
const { loadSuggestionsForStudent, parseDateRange } = require("./demandController");

const travelDateKey = (value) => new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.RIDE_MATCH_TIMEZONE || "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
}).format(new Date(value));

const suggestionWindow = () => {
    const startDate = travelDateKey(new Date());
    const endDate = travelDateKey(Date.now() + 14 * 24 * 60 * 60 * 1000);
    return parseDateRange({ startDate, endDate });
};

const getNotificationCounts = async (req, res) => {
    try {
        const openRides = await Ride.find({
            creator: req.studentId,
            status: "Open",
            departureAt: { $gt: new Date() }
        }).select("_id");
        const incomingRequests = await JoinRequest.countDocuments({
            ride: { $in: openRides.map((ride) => ride._id) },
            status: "Pending"
        });

        const range = suggestionWindow();
        if (range.error) return res.status(400).json({ message: range.error });
        const suggestions = await loadSuggestionsForStudent(req.studentId, range);
        const suggestionIds = new Set(suggestions.clusters.map((cluster) => cluster.id));
        return res.json({
            incomingRequests,
            suggestions: suggestionIds.size
        });
    } catch (error) {
        console.error("Loading notification counts failed:", error.message);
        return res.status(error.status || 500).json({
            message: error.status ? error.message : "Notification counts could not be loaded."
        });
    }
};

module.exports = { getNotificationCounts };
