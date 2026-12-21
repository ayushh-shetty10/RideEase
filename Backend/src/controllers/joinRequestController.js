const mongoose = require("mongoose");
const Ride = require("../models/Ride");
const Student = require("../models/Student");
const JoinRequest = require("../models/JoinRequest");
const { validCoordinates } = require("../services/geocodingService");
const { projectPointToRoute, haversineMeters } = require("../services/routeMatchingService");
const { allocateFare } = require("../services/fareService");
const { cancelledVisibleUntil, isCancelledRideVisible, visibleRideFilter } = require("../services/cancelledRideVisibility");

const publicStudent = (student) => student ? {
    id: student._id?.toString(),
    name: student.name,
    usn: student.usn
} : null;

const passengerDropOffsFor = (ride) => (ride.passengers || []).map((passenger, index) => ({
    id: passenger.student?._id?.toString() || passenger.student?.toString() || `passenger-${index}`,
    name: passenger.student?.name || "Passenger",
    distanceMeters: Number.isFinite(passenger.dropOffDistanceMeters)
        ? passenger.dropOffDistanceMeters
        : ride.routeDistanceMeters
}));

const applyFareShares = async (ride) => {
    if (!Number.isFinite(ride.routeDistanceMeters) || ride.routeDistanceMeters <= 0) return null;
    const passengerDropOffs = passengerDropOffsFor(ride);
    const category = ride.vehicleCategory || "economy_cab";
    const estimate = allocateFare({
        routeDistanceMeters: ride.routeDistanceMeters,
        passengerDropOffs,
        category
    });
    const hasActual = Number.isFinite(ride.actualFareTotal);
    const actual = hasActual ? allocateFare({
        routeDistanceMeters: ride.routeDistanceMeters,
        passengerDropOffs,
        category,
        totalFareRupees: ride.actualFareTotal
    }) : null;
    for (const passenger of ride.passengers || []) {
        const passengerId = passenger.student?._id?.toString() || passenger.student?.toString();
        const estimatedShare = estimate.breakdown.find((item) => item.id === passengerId);
        const actualShare = actual?.breakdown.find((item) => item.id === passengerId);
        if (estimatedShare) passenger.fareShareEstimate = estimatedShare.shareRupees;
        passenger.fareShareActual = actualShare ? actualShare.shareRupees : undefined;
    }
    await ride.save();
    return { estimate, actual };
};

const genderCompatible = (requester, creator, ride) => {
    if (!requester.gender || !creator.gender) return false;
    if (ride.genderPreference === "same_gender" && requester.gender !== creator.gender) return false;
    if (requester.genderConnectionPreference === "same_gender" && requester.gender !== creator.gender) return false;
    if (creator.genderConnectionPreference === "same_gender" && requester.gender !== creator.gender) return false;
    return true;
};

const publicRide = (ride) => {
    if (!ride) return null;
    const passengers = (ride.passengers || []).map((passenger) => ({
        ...publicStudent(passenger.student),
        dropOffName: passenger.dropOffName || ride.destination,
        dropOffType: passenger.dropOffType || "final",
        dropOffCoordinates: passenger.dropOffCoordinates,
        dropOffDistanceMeters: passenger.dropOffDistanceMeters
    }));
    return {
        id: ride._id.toString(),
        source: ride.source,
        destination: ride.destination,
        departureAt: ride.departureAt,
        passengerCapacity: ride.passengerCapacity,
        availableSeats: Math.max(0, ride.passengerCapacity - (ride.passengers || []).length),
        status: ["Open", "Full"].includes(ride.status) && new Date(ride.departureAt) <= new Date()
            ? "Closed"
            : ride.status,
        genderPreference: ride.genderPreference,
        cancelledAt: ride.cancelledAt || null,
        cancelledVisibleUntil: ride.status === "Cancelled" ? cancelledVisibleUntil(ride) : null,
        creator: publicStudent(ride.creator),
        passengers: passengers.filter(Boolean)
    };
};

const assertActiveStudent = async (studentId) => {
    const student = await Student.findById(studentId).select("name usn gender genderConnectionPreference accountStatus mustChangePassword");
    if (!student || student.accountStatus === "pending") throw Object.assign(new Error("Student account was not found."), { status: 404 });
    if (student.mustChangePassword) throw Object.assign(new Error("Change your temporary password before using ride joins."), { status: 403 });
    return student;
};

const createJoinRequest = async (req, res) => {
    const { rideId } = req.params;
    const pickupName = typeof req.body?.pickupName === "string" ? req.body.pickupName.trim() : "";
    const pickupCoordinates = req.body?.pickupCoordinates;
    const dropOffName = typeof req.body?.dropOffName === "string" ? req.body.dropOffName.trim() : "";
    const dropOffCoordinates = req.body?.dropOffCoordinates;
    const dropOffType = req.body?.dropOffType;
    if (!mongoose.isValidObjectId(rideId)) return res.status(400).json({ message: "Ride ID is invalid." });
    if (pickupName.length < 2 || dropOffName.length < 2 ||
        !validCoordinates(pickupCoordinates) || !validCoordinates(dropOffCoordinates) ||
        !["final", "middle"].includes(dropOffType)) {
        return res.status(400).json({ message: "Choose and confirm a valid pickup and drop-off point." });
    }
    try {
        const requester = await assertActiveStudent(req.studentId);
        const ride = await Ride.findById(rideId).populate("creator", "name usn gender genderConnectionPreference");
        if (!ride) return res.status(404).json({ message: "Ride was not found." });
        if (ride.creator._id.toString() === req.studentId) return res.status(409).json({ message: "You cannot request to join your own ride." });
        if (new Date(ride.departureAt) <= new Date()) return res.status(409).json({ message: "This ride has already departed." });
        if (!["Open", "Full"].includes(ride.status) || ride.status !== "Open") {
            return res.status(409).json({ message: ride.status === "Full" ? "This ride is full." : `This ride is ${ride.status.toLower()} and cannot accept join requests.` });
        }
        if ((ride.passengers || []).some((passenger) => passenger.student.toString() === req.studentId)) {
            return res.status(409).json({ message: "You are already an accepted passenger on this ride." });
        }
        if (!genderCompatible(requester, ride.creator, ride)) {
            return res.status(409).json({ message: "Gender preferences are incompatible for this ride." });
        }
        const existing = await JoinRequest.findOne({ ride: rideId, student: req.studentId, status: { $in: ["Pending", "Accepted"] } });
        if (existing) return res.status(409).json({ message: existing.status === "Accepted" ? "You are already accepted for this ride." : "You already have a pending request for this ride." });
        if (!validCoordinates(ride.sourceCoordinates) || !validCoordinates(ride.destinationCoordinates) ||
            !ride.routeGeometry?.coordinates?.length) {
            return res.status(409).json({ message: "This ride's route is unavailable. Search and join again when it is ready." });
        }
        const pickupTolerance = Number(process.env.RIDE_SEARCH_PICKUP_TOLERANCE_METERS) || 1500;
        if (haversineMeters(pickupCoordinates, ride.sourceCoordinates) > pickupTolerance) {
            return res.status(409).json({ message: "The requested pickup is too far from this ride's pickup." });
        }
        const finalDistance = haversineMeters(dropOffCoordinates, ride.destinationCoordinates);
        const finalTolerance = Number(process.env.RIDE_SEARCH_DESTINATION_TOLERANCE_METERS) || 500;
        let destinationDistanceMeters = ride.routeDistanceMeters;
        let validatedDropOffType = "final";
        if (dropOffType === "final") {
            if (finalDistance > finalTolerance) return res.status(409).json({ message: "The selected final destination does not match the ride destination." });
        } else {
            const routeProjection = projectPointToRoute(dropOffCoordinates, ride.routeGeometry);
            const pickupProjection = projectPointToRoute(pickupCoordinates, ride.routeGeometry);
            const finalProjection = projectPointToRoute(ride.destinationCoordinates, ride.routeGeometry);
            const routeTolerance = Number(process.env.RIDE_SEARCH_ROUTE_TOLERANCE_METERS) || 300;
            if (!routeProjection || routeProjection.distanceMeters > routeTolerance ||
                !pickupProjection || !finalProjection ||
                routeProjection.progressMeters <= pickupProjection.progressMeters - 50 ||
                routeProjection.progressMeters >= finalProjection.progressMeters - 50 ||
                finalDistance <= finalTolerance) {
                return res.status(409).json({ message: "The selected drop-off is no longer a valid middle stop. Please search again." });
            }
            validatedDropOffType = "middle";
            destinationDistanceMeters = routeProjection.progressMeters;
        }
        const passengerDropOffs = passengerDropOffsFor(ride);
        passengerDropOffs.push({ id: req.studentId, name: "You", distanceMeters: destinationDistanceMeters });
        let provisionalFareShare = null;
        try {
            const fare = allocateFare({
                routeDistanceMeters: ride.routeDistanceMeters,
                passengerDropOffs,
                category: ride.vehicleCategory || "economy_cab"
            });
            provisionalFareShare = fare.breakdown.find((item) => item.id === req.studentId)?.shareRupees || null;
        } catch (_) {}

        const request = await JoinRequest.create({
            ride: rideId,
            student: req.studentId,
            status: "Pending",
            requestedPickupName: pickupName,
            requestedPickupCoordinates: pickupCoordinates,
            requestedDropOffName: validatedDropOffType === "final" ? ride.destination : dropOffName,
            requestedDropOffCoordinates: validatedDropOffType === "final"
                ? ride.destinationCoordinates
                : dropOffCoordinates,
            requestedDropOffType: validatedDropOffType,
            requestedDropOffDistanceMeters: destinationDistanceMeters,
            provisionalFareShare
        });
        return res.status(201).json({ message: "Join request sent successfully.", request: {
            id: request._id.toString(), ride: rideId, status: request.status, createdAt: request.createdAt,
            requestedDropOffName: request.requestedDropOffName,
            requestedDropOffType: request.requestedDropOffType,
            provisionalFareShare
        }});
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ message: "You already have an active request for this ride." });
        console.error("Creating join request failed:", error.message);
        return res.status(error.status || 500).json({ message: error.status ? error.message : "Join request could not be created." });
    }
};

const listIncomingRequests = async (req, res) => {
    try {
        const rides = await Ride.find(visibleRideFilter({ creator: req.studentId })).select("_id");
        const rideIds = rides.map((ride) => ride._id);
        const requests = await JoinRequest.find({ ride: { $in: rideIds } })
            .populate("student", "name usn")
            .populate({ path: "ride", populate: { path: "creator", select: "name usn" } })
            .sort({ createdAt: -1 });
        return res.json({ requests: requests.map((request) => ({
            id: request._id.toString(),
            status: request.status,
            createdAt: request.createdAt,
            respondedAt: request.respondedAt,
            student: publicStudent(request.student),
            requestedPickupName: request.requestedPickupName,
            requestedPickupCoordinates: request.requestedPickupCoordinates,
            requestedDropOffName: request.requestedDropOffName,
            requestedDropOffCoordinates: request.requestedDropOffCoordinates,
            requestedDropOffType: request.requestedDropOffType,
            requestedDropOffDistanceMeters: request.requestedDropOffDistanceMeters,
            provisionalFareShare: request.provisionalFareShare,
            ride: publicRide(request.ride)
        }))});
    } catch (error) {
        console.error("Loading incoming requests failed:", error.message);
        return res.status(500).json({ message: "Incoming requests could not be loaded." });
    }
};

const listSentRequests = async (req, res) => {
    try {
        const requests = await JoinRequest.find({ student: req.studentId })
            .populate({ path: "ride", populate: [
                { path: "creator", select: "name usn" },
                { path: "passengers.student", select: "name usn" }
            ] })
            .sort({ createdAt: -1 });
        const latestByRide = new Map();
        for (const request of requests) {
            if (!request.ride || !isCancelledRideVisible(request.ride)) continue;
            const rideId = request.ride?._id?.toString() || request.ride?.toString();
            if (rideId && !latestByRide.has(rideId)) latestByRide.set(rideId, request);
        }
        return res.json({ requests: [...latestByRide.values()].map((request) => ({
            id: request._id.toString(),
            status: request.status,
            createdAt: request.createdAt,
            respondedAt: request.respondedAt,
            requestedDropOffName: request.requestedDropOffName,
            requestedDropOffType: request.requestedDropOffType,
            requestedDropOffDistanceMeters: request.requestedDropOffDistanceMeters,
            provisionalFareShare: request.provisionalFareShare,
            ride: publicRide(request.ride)
        }))});
    } catch (error) {
        console.error("Loading sent requests failed:", error.message);
        return res.status(500).json({ message: "Your requests could not be loaded." });
    }
};

const acceptJoinRequest = async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Request ID is invalid." });
    try {
        const request = await JoinRequest.findById(req.params.id).populate("student", "name usn gender genderConnectionPreference");
        if (!request) return res.status(404).json({ message: "Join request was not found." });
        if (request.status !== "Pending") return res.status(409).json({ message: "Only pending requests can be accepted." });
        const ride = await Ride.findById(request.ride).populate("creator", "name usn gender genderConnectionPreference");
        if (!ride) return res.status(404).json({ message: "Ride was not found." });
        if (ride.creator._id.toString() !== req.studentId) return res.status(403).json({ message: "Only the ride creator can accept this request." });
        if (ride.status !== "Open" || new Date(ride.departureAt) <= new Date()) {
            return res.status(409).json({ message: "Only upcoming open rides can accept join requests." });
        }
        if ((ride.passengers || []).length >= ride.passengerCapacity) return res.status(409).json({ message: "This ride is full." });
        if ((ride.passengers || []).some((passenger) => passenger.student.toString() === request.student._id.toString())) {
            return res.status(409).json({ message: "The student is already an accepted passenger." });
        }
        if (!genderCompatible(request.student, ride.creator, ride)) return res.status(409).json({ message: "Gender preferences are incompatible." });
        if (!validCoordinates(request.requestedDropOffCoordinates) ||
            !ride.routeGeometry?.coordinates?.length ||
            !Number.isFinite(request.requestedDropOffDistanceMeters)) {
            return res.status(409).json({ message: "The requested drop-off is stale or invalid. Ask the student to search and request again." });
        }
        if (request.requestedDropOffType === "middle") {
            const projection = projectPointToRoute(request.requestedDropOffCoordinates, ride.routeGeometry);
            const tolerance = Number(process.env.RIDE_SEARCH_ROUTE_TOLERANCE_METERS) || 300;
            if (!projection || projection.distanceMeters > tolerance ||
                Math.abs(projection.progressMeters - request.requestedDropOffDistanceMeters) > 50) {
                return res.status(409).json({ message: "The route or drop-off changed. Ask the student to search again." });
            }
        } else if (haversineMeters(request.requestedDropOffCoordinates, ride.destinationCoordinates) >
            (Number(process.env.RIDE_SEARCH_DESTINATION_TOLERANCE_METERS) || 500)) {
            return res.status(409).json({ message: "The requested destination is stale. Ask the student to search again." });
        }

        const filledAt = new Date();
        const reserved = await Ride.findOneAndUpdate({
            _id: ride._id,
            creator: req.studentId,
            status: "Open",
            "passengers.student": { $ne: request.student._id },
            $expr: { $lt: [{ $size: { $ifNull: ["$passengers", []] } }, "$passengerCapacity"] }
        }, [
            { $set: {
                passengers: { $concatArrays: ["$passengers", [{
                    student: request.student._id,
                    joinedAt: new Date(),
                    dropOffName: request.requestedDropOffType === "final"
                        ? ride.destination
                        : request.requestedDropOffName,
                    dropOffCoordinates: request.requestedDropOffType === "final"
                        ? ride.destinationCoordinates
                        : request.requestedDropOffCoordinates,
                    dropOffType: request.requestedDropOffType,
                    dropOffDistanceMeters: request.requestedDropOffDistanceMeters
                }]] },
                status: { $cond: [
                    { $gte: [{ $add: [{ $size: { $ifNull: ["$passengers", []] } }, 1] }, "$passengerCapacity"] },
                    "Full", "Open"
                ] },
                filledAt: { $cond: [
                    { $gte: [{ $add: [{ $size: { $ifNull: ["$passengers", []] } }, 1] }, "$passengerCapacity"] },
                    { $ifNull: ["$filledAt", filledAt] },
                    null
                ] }
            }}
        ], { new: true, updatePipeline: true }).populate("creator", "name usn").populate("passengers.student", "name usn");
        if (!reserved) return res.status(409).json({ message: "The ride is no longer available or a seat was taken." });

        const updatedRequest = await JoinRequest.findOneAndUpdate(
            { _id: request._id, status: "Pending" },
            { $set: { status: "Accepted", respondedAt: new Date(), respondedBy: req.studentId } },
            { new: true }
        );
        if (!updatedRequest) {
            await Ride.findByIdAndUpdate(reserved._id, {
                $pull: { passengers: { student: request.student._id } },
                $set: { status: "Open", filledAt: null }
            });
            return res.status(409).json({ message: "The join request is no longer pending." });
        }
        try {
            await applyFareShares(reserved);
        } catch (fareError) {
            console.error("Recalculating ride fare failed:", fareError.message);
        }
        return res.json({ message: "Join request accepted.", ride: publicRide(reserved), request: { id: updatedRequest._id.toString(), status: updatedRequest.status } });
    } catch (error) {
        console.error("Accepting join request failed:", error.message);
        return res.status(500).json({ message: "Join request could not be accepted." });
    }
};

const rejectJoinRequest = async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Request ID is invalid." });
    try {
        const request = await JoinRequest.findById(req.params.id);
        if (!request) return res.status(404).json({ message: "Join request was not found." });
        if (request.status !== "Pending") return res.status(409).json({ message: "Only pending requests can be rejected." });
        const ride = await Ride.findById(request.ride);
        if (!ride) return res.status(404).json({ message: "Ride was not found." });
        if (ride.creator.toString() !== req.studentId) return res.status(403).json({ message: "Only the ride creator can reject this request." });
        request.status = "Rejected";
        request.respondedAt = new Date();
        request.respondedBy = req.studentId;
        await request.save();
        return res.json({ message: "Join request rejected.", request: { id: request._id.toString(), status: request.status } });
    } catch (error) {
        console.error("Rejecting join request failed:", error.message);
        return res.status(500).json({ message: "Join request could not be rejected." });
    }
};

const cancelJoinRequest = async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Request ID is invalid." });
    try {
        const request = await JoinRequest.findById(req.params.id);
        if (!request) return res.status(404).json({ message: "Join request was not found." });
        if (request.student.toString() !== req.studentId) return res.status(403).json({ message: "Only the requesting student can cancel this request." });
        if (request.status !== "Pending") return res.status(409).json({ message: "Only pending requests can be cancelled." });
        request.status = "Cancelled";
        request.respondedAt = new Date();
        await request.save();
        return res.json({ message: "Join request cancelled.", request: { id: request._id.toString(), status: request.status } });
    } catch (error) {
        console.error("Cancelling join request failed:", error.message);
        return res.status(500).json({ message: "Join request could not be cancelled." });
    }
};

const leaveRide = async (req, res) => {
    const { rideId } = req.params;
    if (!mongoose.isValidObjectId(rideId)) return res.status(400).json({ message: "Ride ID is invalid." });
    try {
        const ride = await Ride.findById(rideId);
        if (!ride) return res.status(404).json({ message: "Ride was not found." });
        if (!["Open", "Full"].includes(ride.status) || new Date(ride.departureAt) <= new Date()) {
            return res.status(409).json({ message: `This ride is ${ride.status.toLowerCase()} or has departed and participation cannot be changed.` });
        }
        if (!(ride.passengers || []).some((passenger) => passenger.student.toString() === req.studentId)) {
            return res.status(409).json({ message: "You are not an accepted passenger on this ride." });
        }
        const updated = await Ride.findOneAndUpdate(
            { _id: rideId, status: { $in: ["Open", "Full"] }, "passengers.student": req.studentId },
            [
                { $set: {
                    passengers: { $filter: { input: "$passengers", as: "passenger", cond: { $ne: ["$$passenger.student", new mongoose.Types.ObjectId(req.studentId)] } } },
                    status: "Open",
                    filledAt: null
                }}
            ],
            { new: true, updatePipeline: true }
        ).populate("creator", "name usn").populate("passengers.student", "name usn");
        if (!updated) return res.status(409).json({ message: "Your participation could not be updated." });
        await JoinRequest.findOneAndUpdate(
            { ride: rideId, student: req.studentId, status: "Accepted" },
            { $set: { status: "Cancelled", respondedAt: new Date(), leftAt: new Date() } }
        );
        try {
            await applyFareShares(updated);
        } catch (fareError) {
            console.error("Recalculating fare after a passenger left failed:", fareError.message);
        }
        return res.json({ message: "You left the ride.", ride: publicRide(updated) });
    } catch (error) {
        console.error("Leaving ride failed:", error.message);
        return res.status(500).json({ message: "You could not leave the ride." });
    }
};

const listJoinedRides = async (req, res) => {
    try {
        const requests = await JoinRequest.find({ student: req.studentId, status: "Accepted" })
            .populate({ path: "ride", populate: [
                { path: "creator", select: "name usn" },
                { path: "passengers.student", select: "name usn" }
            ] })
            .sort({ createdAt: -1 });
        const latestByRide = new Map();
        for (const request of requests) {
            if (!request.ride || !isCancelledRideVisible(request.ride)) continue;
            const rideId = request.ride?._id?.toString() || request.ride?.toString();
            if (rideId && !latestByRide.has(rideId)) latestByRide.set(rideId, request);
        }
        return res.json({ rides: [...latestByRide.values()].map((request) => ({
            ride: publicRide(request.ride),
            requestStatus: request.status,
            dropOffName: request.requestedDropOffName || request.ride?.destination,
            dropOffType: request.requestedDropOffType || "final",
            dropOffDistanceMeters: request.requestedDropOffDistanceMeters,
            provisionalFareShare: request.provisionalFareShare
        })).filter((entry) => entry.ride && entry.requestStatus === "Accepted") });
    } catch (error) {
        console.error("Loading joined rides failed:", error.message);
        return res.status(500).json({ message: "Your joined rides could not be loaded." });
    }
};

const estimateJoinFare = async (req, res) => {
    const { rideId } = req.params;
    if (!mongoose.isValidObjectId(rideId)) return res.status(400).json({ message: "Ride ID is invalid." });
    const dropOffDistanceMeters = Number(req.body?.dropOffDistanceMeters);
    if (!Number.isFinite(dropOffDistanceMeters) || dropOffDistanceMeters <= 0) {
        return res.status(400).json({ message: "Choose a valid drop-off location." });
    }
    try {
        const ride = await Ride.findById(rideId);
        if (!ride) return res.status(404).json({ message: "Ride was not found." });
        if (!Number.isFinite(ride.routeDistanceMeters) || ride.routeDistanceMeters <= 0) {
            return res.status(409).json({ message: "A reliable route distance is unavailable for a fare estimate." });
        }
        const slackMeters = Math.max(50, ride.routeDistanceMeters * 0.02);
        if (dropOffDistanceMeters > ride.routeDistanceMeters + slackMeters) {
            return res.status(409).json({ message: "The selected drop-off could not be mapped to this ride's route. Search again." });
        }
        const passengerDropOffs = passengerDropOffsFor(ride);
        passengerDropOffs.push({ id: req.studentId, name: "You", distanceMeters: dropOffDistanceMeters });
        const fare = allocateFare({
            routeDistanceMeters: ride.routeDistanceMeters,
            passengerDropOffs,
            category: ride.vehicleCategory || "economy_cab"
        });
        const breakdown = fare.breakdown.find((item) => item.id === req.studentId);
        return res.json({
            estimate: fare,
            studentShareRupees: breakdown?.shareRupees ?? null,
            disclaimer: "Estimated only — actual fare may vary. Surge pricing, tolls, waiting charges and platform fees are excluded."
        });
    } catch (error) {
        return res.status(409).json({ message: error.message || "Fare estimate could not be calculated." });
    }
};

const setActualRideFare = async (req, res) => {
    const { rideId } = req.params;
    if (!mongoose.isValidObjectId(rideId)) return res.status(400).json({ message: "Ride ID is invalid." });
    const totalFare = Number(req.body?.totalFare);
    if (!Number.isFinite(totalFare) || totalFare < 0) {
        return res.status(400).json({ message: "Enter a valid agreed total fare." });
    }
    try {
        const ride = await Ride.findById(rideId).populate("passengers.student", "name usn");
        if (!ride) return res.status(404).json({ message: "Ride was not found." });
        if (ride.creator.toString() !== req.studentId) return res.status(403).json({ message: "Only the ride creator can enter the agreed fare." });
        if (!Number.isFinite(ride.routeDistanceMeters) || ride.routeDistanceMeters <= 0) {
            return res.status(409).json({ message: "A reliable route distance is unavailable for fare allocation." });
        }
        ride.actualFareTotal = totalFare;
        ride.actualFareUpdatedAt = new Date();
        const fare = await applyFareShares(ride);
        return res.json({
            message: "Agreed fare saved. Shares were recalculated from each passenger's drop-off.",
            fare: fare?.actual || null,
            estimate: fare?.estimate || null
        });
    } catch (error) {
        return res.status(409).json({ message: error.message || "Actual fare could not be allocated." });
    }
};

const listConfirmedPassengers = async (req, res) => {
    const { rideId } = req.params;
    if (!mongoose.isValidObjectId(rideId)) return res.status(400).json({ message: "Ride ID is invalid." });
    try {
        const ride = await Ride.findById(rideId).populate("passengers.student", "name usn");
        if (!ride) return res.status(404).json({ message: "Ride was not found." });
        const isParticipant = ride.creator.toString() === req.studentId ||
            (ride.passengers || []).some((passenger) => passenger.student._id.toString() === req.studentId);
        if (!isParticipant) return res.status(403).json({ message: "Only the creator or confirmed passengers can view this passenger list." });
        let fareEstimate = null;
        let fareActual = null;
        try {
            if (Number.isFinite(ride.routeDistanceMeters) && ride.routeDistanceMeters > 0) {
                const passengerDropOffs = passengerDropOffsFor(ride);
                const category = ride.vehicleCategory || "economy_cab";
                fareEstimate = allocateFare({
                    routeDistanceMeters: ride.routeDistanceMeters,
                    passengerDropOffs,
                    category
                });
                if (Number.isFinite(ride.actualFareTotal)) {
                    fareActual = allocateFare({
                        routeDistanceMeters: ride.routeDistanceMeters,
                        passengerDropOffs,
                        category,
                        totalFareRupees: ride.actualFareTotal
                    });
                }
            }
        } catch (fareError) {
            console.error("Building passenger fare breakdown failed:", fareError.message);
        }
        return res.json({
            passengers: (ride.passengers || []).map((passenger) => ({
                ...publicStudent(passenger.student),
                dropOffName: passenger.dropOffName || ride.destination,
                dropOffType: passenger.dropOffType || "final",
                dropOffDistanceMeters: Number.isFinite(passenger.dropOffDistanceMeters)
                    ? passenger.dropOffDistanceMeters
                    : ride.routeDistanceMeters,
                fareShareEstimate: passenger.fareShareEstimate,
                fareShareActual: passenger.fareShareActual
            })),
            vehicleCategory: ride.vehicleCategory || "economy_cab",
            routeDistanceMeters: ride.routeDistanceMeters,
            fareEstimate,
            fareActual,
            actualFareTotal: ride.actualFareTotal,
            actualFareUpdatedAt: ride.actualFareUpdatedAt,
            availableSeats: Math.max(0, ride.passengerCapacity - ride.passengers.length),
            disclaimer: "Estimated only — actual fare may vary. Surge pricing, tolls, waiting charges and platform fees are excluded."
        });
    } catch (error) {
        console.error("Loading confirmed passengers failed:", error.message);
        return res.status(500).json({ message: "Confirmed passengers could not be loaded." });
    }
};

module.exports = {
    createJoinRequest,
    listIncomingRequests,
    listSentRequests,
    acceptJoinRequest,
    rejectJoinRequest,
    cancelJoinRequest,
    leaveRide,
    listJoinedRides,
    listConfirmedPassengers,
    estimateJoinFare,
    setActualRideFare
};
