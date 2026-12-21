const { createHash } = require("node:crypto");
const Ride = require("../models/Ride");
const Student = require("../models/Student");
const {
    buildUserSuggestions,
    clusterRides,
    getClusteringSettings,
    hydrateClusterAssignments,
    getTravelDateStart
} = require("../services/demandClusteringService");

const MAX_CLUSTER_RIDES = 500;
const MAX_DATE_RANGE_DAYS = 90;
const MAX_CLUSTER_CACHE_ENTRIES = 8;
const clusterCache = new Map();
const RIDE_WAIT_MINUTES = (() => {
    const configuredValue = process.env.RIDE_DEMAND_WAIT_MINUTES ??
        process.env.RIDE_DEMAND_FULL_WAIT_MINUTES;
    const value = Number(configuredValue);
    return Number.isFinite(value) && value >= 0 ? value : 15;
})();

const parseDateRange = (query) => {
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    const now = new Date();
    const defaultStart = now.toISOString().slice(0, 10);
    const startDate = query.startDate || defaultStart;
    const endDate = query.endDate || new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    if (!datePattern.test(startDate) || !datePattern.test(endDate)) {
        return { error: "Use YYYY-MM-DD for both travel dates." };
    }

    const utcStart = new Date(`${startDate}T00:00:00.000Z`);
    const utcEnd = new Date(`${endDate}T00:00:00.000Z`);
    if (Number.isNaN(utcStart.getTime()) || Number.isNaN(utcEnd.getTime()) ||
        utcStart.toISOString().slice(0, 10) !== startDate ||
        utcEnd.toISOString().slice(0, 10) !== endDate ||
        utcEnd < utcStart) {
        return { error: "Choose a valid travel date range." };
    }
    const rangeDays = (utcEnd.getTime() - utcStart.getTime()) / (24 * 60 * 60 * 1000) + 1;
    if (rangeDays > MAX_DATE_RANGE_DAYS) {
        return { error: `Travel date ranges cannot exceed ${MAX_DATE_RANGE_DAYS} days.` };
    }
    const endPlusOneDay = new Date(utcEnd.getTime() + 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
    return {
        start: getTravelDateStart(startDate),
        end: getTravelDateStart(endPlusOneDay),
        startDate,
        endDate
    };
};

const publicRide = (ride) => ({
    id: ride._id.toString(),
    source: ride.source,
    destination: ride.destination,
    departureAt: ride.departureAt,
    status: ride.status,
    passengerCapacity: ride.passengerCapacity,
    availableSeats: Math.max(0, ride.passengerCapacity - (ride.passengers || []).length),
    creator: ride.creator ? { name: ride.creator.name || "Student" } : null,
    passengers: (ride.passengers || []).map(({ student }) => ({
        name: student?.name || "Student"
    }))
});

const toPublicCluster = (cluster, settings) => ({
    id: cluster.id,
    mode: cluster.mode,
    requestCount: cluster.requestCount,
    demandLevel: cluster.requestCount >= settings.highDemandThreshold ? "High" : "Moderate",
    source: cluster.source,
    destination: cluster.destination,
    studentCount: cluster.members.length,
    departureStart: cluster.departureStart,
    departureEnd: cluster.departureEnd,
    members: cluster.members,
    rides: cluster.rides.map(publicRide),
    suggestedRides: cluster.suggestedRides.map(publicRide)
});

const getRideClusterAssignments = (rides, settings) => {
    const snapshot = rides.map((ride) => ({
        id: ride._id.toString(),
        source: ride.source,
        destination: ride.destination,
        departureAt: ride.departureAt,
        status: ride.status,
        passengerCapacity: ride.passengerCapacity,
        passengerCount: (ride.passengers || []).length,
        sourceCoordinates: ride.sourceCoordinates,
        destinationCoordinates: ride.destinationCoordinates
    })).sort((first, second) => first.id.localeCompare(second.id));
    const cacheKey = createHash("sha1")
        .update(JSON.stringify({ settings, snapshot }))
        .digest("hex");
    const cachedAssignments = clusterCache.get(cacheKey);
    if (cachedAssignments) {
        clusterCache.delete(cacheKey);
        clusterCache.set(cacheKey, cachedAssignments);
        return hydrateClusterAssignments(cachedAssignments, rides);
    }

    const clusters = clusterRides(rides, settings);
    const assignments = clusters.map((cluster) => ({
        mode: cluster.mode,
        rideIds: cluster.rides.map((ride) => ride._id.toString())
    }));
    clusterCache.set(cacheKey, assignments);
    if (clusterCache.size > MAX_CLUSTER_CACHE_ENTRIES) {
        clusterCache.delete(clusterCache.keys().next().value);
    }
    return clusters;
};

const loadSuggestionsForStudent = async (studentId, range) => {
    const student = await Student.findById(studentId).select("accountStatus mustChangePassword");
    if (!student || student.accountStatus === "pending") {
        throw Object.assign(new Error("Student account was not found."), { status: 404 });
    }
    if (student.mustChangePassword) {
        throw Object.assign(new Error("Change your temporary password before viewing ride suggestions."), { status: 403 });
    }

    const rides = await Ride.find({
        status: { $in: ["Open", "Full"] },
        departureAt: { $gte: range.start, $lt: range.end, $gt: new Date() }
    })
        .select("source destination departureAt status passengerCapacity genderPreference creator passengers sourceCoordinates destinationCoordinates createdAt")
        .populate("creator", "name gender genderConnectionPreference")
        .populate("passengers.student", "name gender genderConnectionPreference")
        .sort({ departureAt: 1 })
        .limit(MAX_CLUSTER_RIDES);

    const settings = getClusteringSettings();
    const clusters = getRideClusterAssignments(rides, settings);
    const waitMinutes = RIDE_WAIT_MINUTES;
    const suggestions = buildUserSuggestions(clusters, studentId, new Date(), waitMinutes)
        .map((cluster) => toPublicCluster(cluster, settings));
    return {
        clusters: suggestions,
        settings,
        waitMinutes,
        rideLimitReached: rides.length === MAX_CLUSTER_RIDES
    };
};

const getDemandClusters = async (req, res) => {
    const range = parseDateRange(req.query);
    if (range.error) return res.status(400).json({ message: range.error });
    try {
        const result = await loadSuggestionsForStudent(req.studentId, range);
        return res.json({
            ...result,
            dateRange: { startDate: range.startDate, endDate: range.endDate },
            message: result.clusters.length
                ? "Suggestions are alternatives only; no rides or passengers have been combined."
                : "No qualifying group of waiting rides can fit together in one ride for this date range."
        });
    } catch (error) {
        console.error("Loading demand clusters failed:", error.message);
        return res.status(error.status || 500).json({
            message: error.status ? error.message : "Smart ride suggestions could not be loaded."
        });
    }
};

const getDemandCluster = async (req, res) => {
    const range = parseDateRange(req.query);
    if (range.error) return res.status(400).json({ message: range.error });
    try {
        const result = await loadSuggestionsForStudent(req.studentId, range);
        const cluster = result.clusters.find((item) => item.id === req.params.id);
        if (!cluster) return res.status(404).json({ message: "Suggestion was not found for your account and this date range." });
        return res.json({ cluster, dateRange: { startDate: range.startDate, endDate: range.endDate } });
    } catch (error) {
        console.error("Loading demand cluster failed:", error.message);
        return res.status(error.status || 500).json({
            message: error.status ? error.message : "Smart ride suggestion could not be loaded."
        });
    }
};

module.exports = { getDemandClusters, getDemandCluster, loadSuggestionsForStudent, parseDateRange };
