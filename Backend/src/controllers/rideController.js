const mongoose = require("mongoose");
const Ride = require("../models/Ride");
const Student = require("../models/Student");
const JoinRequest = require("../models/JoinRequest");
const { ensureRideRoute } = require("../services/rideRouteService");
const { normalizeQuery, validCoordinates } = require("../services/geocodingService");
const { findPotentialMatches } = require("../services/routeMatchingService");
const { projectPointToRoute, haversineMeters } = require("../services/routeMatchingService");
const { allocateFare } = require("../services/fareService");
const { cancelledVisibleUntil, isCancelledRideVisible, visibleRideFilter } = require("../services/cancelledRideVisibility");

const MAX_PASSENGER_CAPACITY = 4;
const MATCH_TIME_WINDOW_MINUTES = Number(process.env.RIDE_MATCH_TIME_WINDOW_MINUTES) || 60;
const allowedFields = new Set([
    "source",
    "destination",
    "departureAt",
    "passengerCapacity",
    "notes",
    "genderPreference",
    "sourceCoordinates",
    "destinationCoordinates",
    "vehicleCategory"
]);

const validateRideFields = (input, current = {}, requireCoordinates = false) => {
    const values = { ...current, ...input };
    const sourceCoordinatesProvided = Object.prototype.hasOwnProperty.call(input, "sourceCoordinates");
    const destinationCoordinatesProvided = Object.prototype.hasOwnProperty.call(input, "destinationCoordinates");
    const source = typeof values.source === "string" ? values.source.trim() : "";
    const destination = typeof values.destination === "string" ? values.destination.trim() : "";
    const notes = values.notes === undefined || values.notes === null
        ? ""
        : typeof values.notes === "string" ? values.notes.trim() : null;
    const departureAt = typeof values.departureAt === "string" || values.departureAt instanceof Date
        ? new Date(values.departureAt)
        : null;
    const passengerCapacity = values.passengerCapacity;
    const genderPreference = values.genderPreference;
    const vehicleCategory = values.vehicleCategory || "economy_cab";

    if (source.length < 2 || source.length > 120) {
        return { error: "Source must be between 2 and 120 characters." };
    }
    if (destination.length < 2 || destination.length > 120) {
        return { error: "Destination must be between 2 and 120 characters." };
    }
    if (source.toLowerCase() === destination.toLowerCase()) {
        return { error: "Source and destination must be different." };
    }
    if (notes === null || notes.length > 500) {
        return { error: "Additional notes must be 500 characters or fewer." };
    }
    if (
        typeof values.departureAt === "string" &&
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(values.departureAt)
    ) {
        return { error: "Choose a valid departure date and time." };
    }
    if (!departureAt || Number.isNaN(departureAt.getTime())) {
        return { error: "Choose a valid departure date and time." };
    }
    if (departureAt.getTime() <= Date.now()) {
        return { error: "Departure must be in the future." };
    }
    if (!Number.isInteger(passengerCapacity) || passengerCapacity < 1 || passengerCapacity > MAX_PASSENGER_CAPACITY) {
        return { error: `Passenger capacity must be between 1 and ${MAX_PASSENGER_CAPACITY}.` };
    }
    if (!["same_gender", "any_gender"].includes(genderPreference)) {
        return { error: "Choose a valid co-passenger preference." };
    }
    if (!["economy_cab", "next_cab", "auto"].includes(vehicleCategory)) {
        return { error: "Choose a valid vehicle/fare category." };
    }
    if (sourceCoordinatesProvided && !validCoordinates(input.sourceCoordinates)) {
        return { error: "Select a valid pickup point on the map." };
    }
    if (destinationCoordinatesProvided && !validCoordinates(input.destinationCoordinates)) {
        return { error: "Select a valid destination point on the map." };
    }
    if (requireCoordinates &&
        (!validCoordinates(values.sourceCoordinates) || !validCoordinates(values.destinationCoordinates))) {
        return { error: "Select both pickup and destination points on the map." };
    }

    return {
        values: {
            source,
            destination,
            departureAt,
            passengerCapacity,
            notes,
            genderPreference,
            vehicleCategory,
            ...(sourceCoordinatesProvided ? { sourceCoordinates: input.sourceCoordinates } : {}),
            ...(destinationCoordinatesProvided ? { destinationCoordinates: input.destinationCoordinates } : {})
        }
    };
};

const publicRide = (ride) => {
    const value = typeof ride.toObject === "function" ? ride.toObject() : ride;
    return {
        id: value._id?.toString() || value.id,
        source: value.source,
        destination: value.destination,
        sourceCoordinates: value.sourceCoordinates,
        destinationCoordinates: value.destinationCoordinates,
        departureAt: value.departureAt,
        passengerCapacity: value.passengerCapacity,
        availableSeats: Math.max(0, value.passengerCapacity - (value.passengers || []).length),
        notes: value.notes,
        status: ["Open", "Full"].includes(value.status) && new Date(value.departureAt) <= new Date()
            ? "Closed"
            : value.status,
        genderPreference: value.genderPreference,
        vehicleCategory: value.vehicleCategory || "economy_cab",
        route: value.routeGeometry?.type === "LineString" &&
            value.routeGeometry.coordinates?.length >= 2 &&
            Number.isFinite(value.routeDistanceMeters) &&
            Number.isFinite(value.routeDurationSeconds) ? {
            distanceMeters: value.routeDistanceMeters,
            durationSeconds: value.routeDurationSeconds,
            provider: value.routeProvider,
            resolvedSource: value.sourceMatchedLocation,
            resolvedDestination: value.destinationMatchedLocation
        } : null,
        creator: value.creator && typeof value.creator === "object"
            ? { name: value.creator.name }
            : undefined,
        passengers: (value.passengers || []).map((passenger) => ({
            name: passenger.student?.name || passenger.name || "Student"
        })),
        createdAt: value.createdAt,
        updatedAt: value.updatedAt,
        cancelledAt: value.cancelledAt || null,
        cancelledVisibleUntil: value.status === "Cancelled" ? cancelledVisibleUntil(value) : null
    };
};

const rideResponse = (ride, studentId) => ({
    ride: publicRide(ride),
    isCreator: ride.creator?._id
        ? ride.creator._id.toString() === studentId
        : ride.creator?.toString() === studentId,
    isPassenger: (ride.passengers || []).some((passenger) =>
        (passenger.student?._id || passenger.student)?.toString() === studentId
    )
});

const ridePopulate = (query) => query
    .populate({ path: "creator", select: "name" })
    .populate({ path: "passengers.student", select: "name" });

const matchRidePopulate = (query) => query
    .populate({ path: "creator", select: "name gender" })
    .populate({ path: "passengers.student", select: "name" });

const routeErrorStatus = (error) => {
    if (["LOCATION_NOT_FOUND", "LOCATION_AMBIGUOUS", "LOCATION_CONTEXT_REQUIRED", "NO_ROUTE"].includes(error.code)) return 422;
    if (error.code === "INVALID_COORDINATES") return 400;
    if (error.code === "EXTERNAL_QUEUE_FULL" || error.code === "ROUTING_UNAVAILABLE" ||
        error.code === "GEOCODING_UNAVAILABLE") return 503;
    return 500;
};

const matchesForRide = async (ride) => {
    const departureAt = new Date(ride.departureAt).getTime();
    const windowMs = MATCH_TIME_WINDOW_MINUTES * 60 * 1000;
    const candidates = await matchRidePopulate(Ride.find({
        _id: { $ne: ride._id },
        status: "Open",
        departureAt: {
            $gte: new Date(departureAt - windowMs),
            $lte: new Date(departureAt + windowMs),
            $gt: new Date()
        },
        routeGeometry: { $exists: true }
    }).limit(200));
    return findPotentialMatches(ride, candidates);
};

const publicMatch = (match) => ({
    ride: publicRide(match.ride),
    overlapPercent: match.similarityPercent,
    subjectRouteOverlapPercent: match.firstOverlapPercent,
    matchingRouteOverlapPercent: match.secondOverlapPercent
});

const createRide = async (req, res) => {
    const input = req.body || {};
    if (Object.keys(input).some((field) => !allowedFields.has(field))) {
        return res.status(400).json({ message: "Ride contains unsupported fields." });
    }

    try {
        const student = await Student.findById(req.studentId).select("accountStatus mustChangePassword genderConnectionPreference");
        if (!student || student.accountStatus === "pending") {
            return res.status(404).json({ message: "Student account was not found." });
        }
        if (student.mustChangePassword) {
            return res.status(403).json({ message: "Change your temporary password before creating a ride." });
        }
        const validation = validateRideFields({
            ...input,
            genderPreference: input.genderPreference || student.genderConnectionPreference
        }, {}, true);
        if (validation.error) {
            return res.status(400).json({ message: validation.error });
        }
        const ride = await Ride.create({
            ...validation.values,
            creator: req.studentId
        });
        let routeMessage = "";
        try {
            await ensureRideRoute(ride);
            routeMessage = `Route calculated using ${ride.routeProvider === "osrm" ? "OSRM" : "development mock routing"}.`;
        } catch (routeError) {
            console.error("Calculating new ride route failed:", routeError.code || routeError.message);
            routeMessage = `Ride created, but its route is unavailable: ${routeError.message}`;
        }
        const populatedRide = await ridePopulate(Ride.findById(ride._id));
        return res.status(201).json({
            message: "Ride created successfully.",
            routeMessage,
            ...rideResponse(populatedRide, req.studentId)
        });
    } catch (error) {
        console.error("Creating ride failed:", error.message);
        return res.status(500).json({ message: "Ride could not be created. Please try again." });
    }
};

const listAvailableRides = async (req, res) => {
    try {
        const rides = await ridePopulate(Ride.find({
            status: { $in: ["Open", "Full"] },
            departureAt: { $gt: new Date() }
        }).sort({ departureAt: 1 }).limit(100));
        const requests = await JoinRequest.find({
            student: req.studentId,
            ride: { $in: rides.map((ride) => ride._id) }
        }).select("ride status createdAt").sort({ createdAt: -1 });
        const latestRequestStatus = new Map();
        for (const request of requests) {
            const rideId = request.ride.toString();
            if (!latestRequestStatus.has(rideId)) latestRequestStatus.set(rideId, request.status);
        }
        return res.json({
            rides: rides.map((ride) => ({
                ...rideResponse(ride, req.studentId),
                myJoinRequestStatus: latestRequestStatus.get(ride._id.toString()) || null
            }))
        });
    } catch (error) {
        console.error("Loading available rides failed:", error.message);
        return res.status(500).json({ message: "Available rides could not be loaded." });
    }
};

const previewFare = (ride, passengerDropOffs, studentId) => {
    try {
        const fare = allocateFare({
            routeDistanceMeters: ride.routeDistanceMeters,
            passengerDropOffs,
            category: ride.vehicleCategory || "economy_cab"
        });
        return {
            estimatedFare: fare,
            studentShareRupees: fare.breakdown.find((item) => item.id === studentId)?.shareRupees ?? null,
            estimatedTotalFareRupees: fare.totalFareRupees
        };
    } catch (error) {
        return { estimatedFare: null, studentShareRupees: null, estimatedTotalFareRupees: null };
    }
};

const searchAvailableRides = async (req, res) => {
    const pickupName = typeof req.body?.pickupName === "string" ? req.body.pickupName.trim() : "";
    const destinationName = typeof req.body?.destinationName === "string" ? req.body.destinationName.trim() : "";
    const pickupCoordinates = req.body?.pickupCoordinates;
    const destinationCoordinates = req.body?.destinationCoordinates;
    const searchedDeparture = new Date(req.body?.departureAt);
    if (pickupName.length < 2 || destinationName.length < 2 ||
        !validCoordinates(pickupCoordinates) || !validCoordinates(destinationCoordinates)) {
        return res.status(400).json({ message: "Choose confirmed pickup and destination points." });
    }
    if (Number.isNaN(searchedDeparture.getTime())) {
        return res.status(400).json({ message: "Choose a travel date and departure time." });
    }
    try {
        const requester = await Student.findById(req.studentId).select("gender genderConnectionPreference accountStatus mustChangePassword");
        if (!requester || requester.accountStatus === "pending") return res.status(404).json({ message: "Student account was not found." });
        if (requester.mustChangePassword) return res.status(403).json({ message: "Change your temporary password before searching rides." });

        const pickupToleranceMeters = Number(process.env.RIDE_SEARCH_PICKUP_TOLERANCE_METERS) || 1500;
        const routeToleranceMeters = Number(process.env.RIDE_SEARCH_ROUTE_TOLERANCE_METERS) || 300;
        const destinationToleranceMeters = Number(process.env.RIDE_SEARCH_DESTINATION_TOLERANCE_METERS) || 500;
        const configuredTolerance = Number(process.env.RIDE_SEARCH_DEPARTURE_TOLERANCE_MINUTES);
        const departureToleranceMinutes = Number.isFinite(configuredTolerance) && configuredTolerance > 0
            ? configuredTolerance
            : 60;
        const departureToleranceMs = departureToleranceMinutes * 60 * 1000;
        const travelDateKey = (value) => new Intl.DateTimeFormat("en-CA", {
            timeZone: process.env.RIDE_MATCH_TIMEZONE || "Asia/Kolkata",
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).format(new Date(value));
        const searchedDate = travelDateKey(searchedDeparture);
        const rides = await ridePopulate(Ride.find({
            status: "Open",
            departureAt: {
                $gt: new Date(),
                $gte: new Date(searchedDeparture.getTime() - departureToleranceMs),
                $lte: new Date(searchedDeparture.getTime() + departureToleranceMs)
            },
            routeGeometry: { $exists: true }
        }).sort({ departureAt: 1 }).limit(100));
        const eligible = [];
        for (const ride of rides) {
            if (ride.creator._id.toString() === req.studentId) continue;
            if ((ride.passengers || []).length >= ride.passengerCapacity) continue;
            if (ride.genderPreference === "same_gender" && (!requester.gender || requester.gender !== ride.creator.gender)) continue;
            if (requester.genderConnectionPreference === "same_gender" && (!ride.creator.gender || requester.gender !== ride.creator.gender)) continue;
            if (ride.creator.genderConnectionPreference === "same_gender" && (!requester.gender || requester.gender !== ride.creator.gender)) continue;
            if (!validCoordinates(ride.sourceCoordinates) || !validCoordinates(ride.destinationCoordinates) ||
                !ride.routeGeometry?.coordinates?.length) continue;
            const departureDeltaMs = Math.abs(new Date(ride.departureAt).getTime() - searchedDeparture.getTime());
            if (travelDateKey(ride.departureAt) !== searchedDate || departureDeltaMs > departureToleranceMs) continue;

            const pickupDistance = haversineMeters(pickupCoordinates, ride.sourceCoordinates);
            if (pickupDistance > pickupToleranceMeters) continue;
            const finalDistance = haversineMeters(destinationCoordinates, ride.destinationCoordinates);
            if (finalDistance <= destinationToleranceMeters) {
                const passengerDropOffs = (ride.passengers || []).map((passenger, index) => ({
                    id: passenger.student?._id?.toString() || `passenger-${index}`,
                    name: passenger.student?.name || "Passenger",
                    distanceMeters: Number.isFinite(passenger.dropOffDistanceMeters)
                        ? passenger.dropOffDistanceMeters
                        : ride.routeDistanceMeters
                }));
                passengerDropOffs.push({
                    id: req.studentId,
                    name: "You",
                    distanceMeters: ride.routeDistanceMeters
                });
                const fare = previewFare(ride, passengerDropOffs, req.studentId);
                eligible.push({
                    ...rideResponse(ride, req.studentId),
                    matchType: "same_destination",
                    searchedDestination: { name: destinationName, coordinates: destinationCoordinates },
                    departureDeltaMinutes: Math.round(departureDeltaMs / 60000),
                    ...fare
                });
                continue;
            }

            const projection = projectPointToRoute(destinationCoordinates, ride.routeGeometry);
            if (!projection || projection.distanceMeters > routeToleranceMeters) continue;
            const pickupProgress = projectPointToRoute(pickupCoordinates, ride.routeGeometry);
            const finalProgress = projectPointToRoute(ride.destinationCoordinates, ride.routeGeometry);
            if (!pickupProgress || !finalProgress) continue;
            if (projection.progressMeters <= pickupProgress.progressMeters - 50 ||
                projection.progressMeters >= finalProgress.progressMeters - 50 ||
                projection.progressMeters >= ride.routeDistanceMeters - 50) continue;

            const passengerDropOffs = (ride.passengers || []).map((passenger, index) => ({
                id: passenger.student?._id?.toString() || `passenger-${index}`,
                name: passenger.student?.name || "Passenger",
                distanceMeters: Number.isFinite(passenger.dropOffDistanceMeters)
                    ? passenger.dropOffDistanceMeters
                    : ride.routeDistanceMeters
            }));
            passengerDropOffs.push({
                id: req.studentId,
                name: "You",
                distanceMeters: projection.progressMeters
            });
            const fare = previewFare(ride, passengerDropOffs, req.studentId);
            eligible.push({
                ...rideResponse(ride, req.studentId),
                matchType: "middle_stop",
                searchedDestination: { name: destinationName, coordinates: destinationCoordinates },
                middleStopDistanceMeters: projection.progressMeters,
                departureDeltaMinutes: Math.round(departureDeltaMs / 60000),
                ...fare
            });
        }
        eligible.sort((first, second) => first.departureDeltaMinutes - second.departureDeltaMinutes ||
            new Date(first.ride.departureAt) - new Date(second.ride.departureAt));
        return res.json({
            rides: eligible,
            searched: {
                pickup: { name: pickupName, coordinates: pickupCoordinates },
                destination: { name: destinationName, coordinates: destinationCoordinates },
                departureAt: searchedDeparture.toISOString()
            },
            departureToleranceMinutes,
            message: eligible.length
                ? "Matching rides found, closest to your departure time first."
                : "No rides matched this route and departure time. Middle-stop results use each ride's stored road route, so rides without route geometry are excluded."
        });
    } catch (error) {
        console.error("Searching available rides failed:", error.message);
        return res.status(500).json({ message: "Available rides could not be searched." });
    }
};

const listMyRides = async (req, res) => {
    try {
        const rides = await ridePopulate(Ride.find(visibleRideFilter({ creator: req.studentId }))
            .sort({ departureAt: -1 })
            .limit(100));
        return res.json({
            rides: rides.map((ride) => ({
                ...rideResponse(ride, req.studentId)
            }))
        });
    } catch (error) {
        console.error("Loading your rides failed:", error.message);
        return res.status(500).json({ message: "Your rides could not be loaded." });
    }
};

const getRide = async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: "Ride ID is invalid." });
    }

    try {
        const ride = await ridePopulate(Ride.findById(req.params.id));
        if (!ride) {
            return res.status(404).json({ message: "Ride was not found." });
        }
        if (!isCancelledRideVisible(ride)) {
            return res.status(404).json({ message: "This cancelled ride is no longer shown." });
        }
        return res.json(rideResponse(ride, req.studentId));
    } catch (error) {
        console.error("Loading ride details failed:", error.message);
        return res.status(500).json({ message: "Ride details could not be loaded." });
    }
};

const updateRide = async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: "Ride ID is invalid." });
    }
    const input = req.body || {};
    if (!Object.keys(input).length || Object.keys(input).some((field) => !allowedFields.has(field))) {
        return res.status(400).json({ message: "Provide valid ride details to update." });
    }

    try {
        const ride = await Ride.findById(req.params.id);
        if (!ride || !isCancelledRideVisible(ride)) {
            return res.status(404).json({ message: ride ? "This cancelled ride is no longer shown." : "Ride was not found." });
        }
        if (ride.creator.toString() !== req.studentId) {
            return res.status(403).json({ message: "Only the ride creator can edit this ride." });
        }
        if (ride.status !== "Open" || new Date(ride.departureAt) <= new Date()) {
            return res.status(409).json({ message: "Only open rides can be edited." });
        }

        const validation = validateRideFields(input, ride.toObject());
        if (validation.error) {
            return res.status(400).json({ message: validation.error });
        }
        const sourceChanged = normalizeQuery(validation.values.source) !== normalizeQuery(ride.source);
        const destinationChanged = normalizeQuery(validation.values.destination) !== normalizeQuery(ride.destination);
        const sourceCoordinatesChanged = Object.prototype.hasOwnProperty.call(input, "sourceCoordinates") &&
            (!validCoordinates(ride.sourceCoordinates) ||
                input.sourceCoordinates.some((coordinate, index) => coordinate !== ride.sourceCoordinates[index]));
        const destinationCoordinatesChanged = Object.prototype.hasOwnProperty.call(input, "destinationCoordinates") &&
            (!validCoordinates(ride.destinationCoordinates) ||
                input.destinationCoordinates.some((coordinate, index) => coordinate !== ride.destinationCoordinates[index]));
        Object.assign(ride, validation.values);
        const routeInputsChanged = sourceCoordinatesChanged || destinationCoordinatesChanged ||
            (sourceChanged && !validCoordinates(ride.sourceCoordinates)) ||
            (destinationChanged && !validCoordinates(ride.destinationCoordinates));
        if (sourceChanged) {
            ride.sourceMatchedLocation = undefined;
        }
        if (destinationChanged) {
            ride.destinationMatchedLocation = undefined;
        }
        if (routeInputsChanged) {
            ride.routeGeometry = undefined;
            ride.routeDistanceMeters = undefined;
            ride.routeDurationSeconds = undefined;
            ride.routeCalculatedAt = undefined;
            ride.routeCacheKey = undefined;
            ride.routeProvider = undefined;
        }
        await ride.save();
        let routeMessage = "";
        if (routeInputsChanged) {
            try {
                await ensureRideRoute(ride);
                routeMessage = `Locations updated and route calculated using ${ride.routeProvider === "osrm" ? "OSRM" : "development mock routing"}.`;
            } catch (routeError) {
                console.error("Refreshing edited ride route failed:", routeError.code || routeError.message);
                routeMessage = `Ride updated, but its new route is unavailable: ${routeError.message}`;
            }
        }
        const populatedRide = await ridePopulate(Ride.findById(ride._id));
        return res.json({
            message: "Ride updated successfully.",
            routeMessage,
            ...rideResponse(populatedRide, req.studentId)
        });
    } catch (error) {
        console.error("Updating ride failed:", error.message);
        return res.status(500).json({ message: "Ride could not be updated. Please try again." });
    }
};

const refreshRideRoute = async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: "Ride ID is invalid." });
    }

    try {
        const ride = await Ride.findById(req.params.id);
        if (!ride || !isCancelledRideVisible(ride)) {
            return res.status(404).json({ message: ride ? "This cancelled ride is no longer shown." : "Ride was not found." });
        }
        if (ride.creator.toString() !== req.studentId) {
            return res.status(403).json({ message: "Only the ride creator can refresh its route." });
        }
        if (ride.status !== "Open") {
            return res.status(409).json({ message: "Only open rides can refresh their route." });
        }

        const result = await ensureRideRoute(ride);
        const populatedRide = await ridePopulate(Ride.findById(ride._id));
        return res.json({
            message: result.reused
                ? "The stored route is up to date."
                : `Route calculated using ${result.provider === "osrm" ? "OSRM" : "development mock routing"}.`,
            ...rideResponse(populatedRide, req.studentId)
        });
    } catch (error) {
        console.error("Refreshing ride route failed:", error.code || error.message);
        return res.status(routeErrorStatus(error)).json({
            message: error.message || "Route could not be calculated. Please try again later."
        });
    }
};

const getRideMatches = async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: "Ride ID is invalid." });
    }

    try {
        const ride = await matchRidePopulate(Ride.findById(req.params.id));
        if (!ride || !isCancelledRideVisible(ride)) {
            return res.status(404).json({ message: ride ? "This cancelled ride is no longer shown." : "Ride was not found." });
        }
        if (ride.status !== "Open" || new Date(ride.departureAt) <= new Date()) {
            return res.status(409).json({ message: "Potential matches are available only for upcoming open rides." });
        }
        if (!ride.routeGeometry?.coordinates?.length) {
            return res.status(409).json({ message: "A route has not been calculated for this ride yet. Its creator can retry route calculation." });
        }
        const matches = await matchesForRide(ride);
        return res.json({
            matches: matches.map(publicMatch),
            message: "Potential matches only; these are not confirmed shared rides."
        });
    } catch (error) {
        console.error("Finding ride matches failed:", error.message);
        return res.status(500).json({ message: "Potential matches could not be loaded." });
    }
};

const getMyRideMatches = async (req, res) => {
    try {
        const rides = await matchRidePopulate(Ride.find({
            creator: req.studentId,
            status: "Open",
            departureAt: { $gt: new Date() },
            routeGeometry: { $exists: true }
        }).sort({ departureAt: 1 }).limit(20));
        const results = [];
        for (const ride of rides) {
            const matches = await matchesForRide(ride);
            results.push({
                ride: publicRide(ride),
                matches: matches.map(publicMatch)
            });
        }
        return res.json({ rides: results });
    } catch (error) {
        console.error("Loading your ride matches failed:", error.message);
        return res.status(500).json({ message: "Your potential matches could not be loaded." });
    }
};

const cancelRide = async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: "Ride ID is invalid." });
    }

    try {
        const ride = await Ride.findById(req.params.id);
        if (!ride) {
            return res.status(404).json({ message: "Ride was not found." });
        }
        if (ride.creator.toString() !== req.studentId) {
            return res.status(403).json({ message: "Only the ride creator can cancel this ride." });
        }
        if (!["Open", "Full"].includes(ride.status) || new Date(ride.departureAt) <= new Date()) {
            return res.status(409).json({ message: "Only upcoming open or full rides can be cancelled." });
        }

        ride.status = "Cancelled";
        ride.cancelledAt = new Date();
        await ride.save();
        await JoinRequest.updateMany(
            { ride: ride._id, status: "Pending" },
            { $set: { status: "Cancelled", respondedAt: new Date() } }
        );
        const populatedRide = await ridePopulate(Ride.findById(ride._id));
        return res.json({
            message: "Ride cancelled successfully.",
            ...rideResponse(populatedRide, req.studentId)
        });
    } catch (error) {
        console.error("Cancelling ride failed:", error.message);
        return res.status(500).json({ message: "Ride could not be cancelled. Please try again." });
    }
};

module.exports = {
    createRide,
    listAvailableRides,
    searchAvailableRides,
    listMyRides,
    getRide,
    updateRide,
    cancelRide,
    refreshRideRoute,
    getRideMatches,
    getMyRideMatches,
    validateRideFields
};
