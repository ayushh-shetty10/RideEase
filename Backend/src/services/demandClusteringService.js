const { createHash } = require("node:crypto");

const finiteSetting = (name, fallback, minimum) => {
    const value = Number(process.env[name]);
    return Number.isFinite(value) && value >= minimum ? value : fallback;
};
const travelTimeZone = process.env.RIDE_MATCH_TIMEZONE || "Asia/Kolkata";
const travelDateFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: travelTimeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
});

const getTravelDate = (value) => {
    const parts = Object.fromEntries(
        travelDateFormatter.formatToParts(new Date(value))
            .filter((part) => part.type !== "literal")
            .map(({ type, value: partValue }) => [type, partValue])
    );
    return `${parts.year}-${parts.month}-${parts.day}`;
};

const getTravelDateStart = (dateString) => {
    const [year, month, day] = dateString.split("-").map(Number);
    const target = Date.UTC(year, month - 1, day);
    let timestamp = target;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        const parts = Object.fromEntries(
            travelDateFormatter.formatToParts(new Date(timestamp))
                .filter((part) => part.type !== "literal")
                .map(({ type, value }) => [type, Number(value)])
        );
        const formattedAsUtc = Date.UTC(
            parts.year,
            parts.month - 1,
            parts.day,
            parts.hour,
            parts.minute,
            parts.second
        );
        const adjustment = target - formattedAsUtc;
        timestamp += adjustment;
        if (adjustment === 0) break;
    }
    return new Date(timestamp);
};

const getClusteringSettings = () => ({
    epsilon: finiteSetting("RIDE_CLUSTER_EPSILON", 1, 0.01),
    minPoints: Math.floor(finiteSetting("RIDE_CLUSTER_MIN_POINTS", 2, 2)),
    locationRadiusKm: finiteSetting("RIDE_CLUSTER_LOCATION_RADIUS_KM", 5, 0.1),
    timeWindowMinutes: finiteSetting("RIDE_CLUSTER_TIME_WINDOW_MINUTES", 60, 1),
    highDemandThreshold: Math.floor(finiteSetting("RIDE_CLUSTER_HIGH_DEMAND_THRESHOLD", 4, 2))
});

const normalizeLocation = (location) => typeof location === "string"
    ? location.trim().toLocaleLowerCase("en").replace(/\s+/g, " ")
    : "";

const validCoordinates = (coordinates) => Array.isArray(coordinates) &&
    coordinates.length === 2 &&
    Number.isFinite(coordinates[0]) &&
    Number.isFinite(coordinates[1]) &&
    coordinates[0] >= -180 && coordinates[0] <= 180 &&
    coordinates[1] >= -90 && coordinates[1] <= 90;

const haversineKm = (first, second) => {
    const radians = (degrees) => degrees * Math.PI / 180;
    const [firstLongitude, firstLatitude] = first;
    const [secondLongitude, secondLatitude] = second;
    const latitudeDelta = radians(secondLatitude - firstLatitude);
    const longitudeDelta = radians(secondLongitude - firstLongitude);
    const value = Math.sin(latitudeDelta / 2) ** 2 +
        Math.cos(radians(firstLatitude)) * Math.cos(radians(secondLatitude)) *
        Math.sin(longitudeDelta / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
};

const dateKey = (ride) => getTravelDate(ride.departureAt);
const departureMinutes = (ride) => new Date(ride.departureAt).getTime() / 60000;
const rideId = (ride) => ride._id?.toString() || ride.id;

const dbscan = (points, epsilon, minPoints, distance) => {
    const labels = new Array(points.length).fill(null);
    const clusters = [];
    let clusterNumber = 0;
    const neighboursOf = (index) => points.reduce((matches, point, candidateIndex) => {
        if (distance(points[index], point) <= epsilon) matches.push(candidateIndex);
        return matches;
    }, []);

    for (let index = 0; index < points.length; index += 1) {
        if (labels[index] !== null) continue;
        const neighbours = neighboursOf(index);
        if (neighbours.length < minPoints) {
            labels[index] = -1;
            continue;
        }

        clusterNumber += 1;
        const cluster = [];
        const queued = new Set(neighbours);
        const queue = [...neighbours];
        labels[index] = clusterNumber;

        for (let cursor = 0; cursor < queue.length; cursor += 1) {
            const candidateIndex = queue[cursor];
            if (labels[candidateIndex] === -1) labels[candidateIndex] = clusterNumber;
            if (labels[candidateIndex] !== null) continue;

            labels[candidateIndex] = clusterNumber;
            const candidateNeighbours = neighboursOf(candidateIndex);
            if (candidateNeighbours.length >= minPoints) {
                for (const neighbourIndex of candidateNeighbours) {
                    if (!queued.has(neighbourIndex)) {
                        queued.add(neighbourIndex);
                        queue.push(neighbourIndex);
                    }
                }
            }
        }

        for (let pointIndex = 0; pointIndex < labels.length; pointIndex += 1) {
            if (labels[pointIndex] === clusterNumber) cluster.push(points[pointIndex]);
        }
        clusters.push(cluster);
    }

    return { clusters, noise: points.filter((_, index) => labels[index] === -1) };
};

const clusterIdFor = (mode, rides) => `cluster-${createHash("sha1")
    .update(`${mode}:${rides.map(rideId).sort().join(":")}`)
    .digest("hex")
    .slice(0, 12)}`;

const describeCluster = (mode, rides) => {
    const orderedRides = [...rides].sort((first, second) =>
        new Date(first.departureAt) - new Date(second.departureAt));
    const countLocations = (key) => {
        const counts = new Map();
        for (const ride of orderedRides) {
            const label = ride[key].trim();
            const normalized = normalizeLocation(label);
            const current = counts.get(normalized);
            counts.set(normalized, { label: current?.label || label, count: (current?.count || 0) + 1 });
        }
        return [...counts.values()].sort((first, second) => second.count - first.count)[0]?.label || "";
    };
    const times = orderedRides.map((ride) => new Date(ride.departureAt));

    return {
        id: clusterIdFor(mode, orderedRides),
        mode,
        requestCount: orderedRides.length,
        source: countLocations("source"),
        destination: countLocations("destination"),
        departureStart: times[0],
        departureEnd: times[times.length - 1],
        rides: orderedRides
    };
};

const clusterRides = (rides, settings = getClusteringSettings()) => {
    const coordinateRides = [];
    const fallbackRides = [];
    const seenRideIds = new Set();
    for (const ride of rides) {
        if (!["Open", "Full"].includes(ride.status)) continue;
        if (
            ride.status === "Open" &&
            ride.passengerCapacity <= (ride.passengers || []).length
        ) continue;
        const id = rideId(ride);
        if (id && seenRideIds.has(id)) continue;
        if (id) seenRideIds.add(id);
        if (validCoordinates(ride.sourceCoordinates) && validCoordinates(ride.destinationCoordinates)) {
            coordinateRides.push(ride);
        } else if (normalizeLocation(ride.source).length >= 2 && normalizeLocation(ride.destination).length >= 2) {
            fallbackRides.push(ride);
        }
    }

    // Scale each dimension separately so distance is bounded by the strictest route/time threshold.
    const coordinateResult = dbscan(
        coordinateRides,
        settings.epsilon,
        settings.minPoints,
        (first, second) => {
            if (dateKey(first) !== dateKey(second)) return Infinity;
            const sourceDistance = haversineKm(first.sourceCoordinates, second.sourceCoordinates);
            const destinationDistance = haversineKm(first.destinationCoordinates, second.destinationCoordinates);
            const timeDistance = Math.abs(departureMinutes(first) - departureMinutes(second));
            return Math.max(
                sourceDistance / settings.locationRadiusKm,
                destinationDistance / settings.locationRadiusKm,
                timeDistance / settings.timeWindowMinutes
            );
        }
    );
    const fallbackRoutes = new Map();
    for (const ride of fallbackRides) {
        const key = [
            dateKey(ride),
            normalizeLocation(ride.source),
            normalizeLocation(ride.destination)
        ].join("|");
        const routeRides = fallbackRoutes.get(key) || [];
        routeRides.push(ride);
        fallbackRoutes.set(key, routeRides);
    }
    const fallbackClusters = [];
    for (const routeRides of fallbackRoutes.values()) {
        const ordered = routeRides.sort((first, second) => departureMinutes(first) - departureMinutes(second));
        let start = 0;
        while (start < ordered.length) {
            let end = start + 1;
            while (
                end < ordered.length &&
                departureMinutes(ordered[end]) - departureMinutes(ordered[start]) <= settings.timeWindowMinutes
            ) end += 1;
            const group = ordered.slice(start, end);
            if (group.length >= settings.minPoints) {
                fallbackClusters.push(describeCluster("location-name-fallback", group));
            }
            start = group.length > 1 ? end : start + 1;
        }
    }

    return [
        ...coordinateResult.clusters.map((cluster) => describeCluster("coordinates", cluster)),
        ...fallbackClusters
    ].sort((first, second) => first.departureStart - second.departureStart);
};

const hydrateClusterAssignments = (assignments, rides) => {
    const ridesById = new Map(rides.map((ride) => [rideId(ride), ride]));
    return assignments.map((assignment) => {
        const group = assignment.rideIds.map((id) => ridesById.get(id)).filter(Boolean);
        return group.length ? describeCluster(assignment.mode, group) : null;
    }).filter(Boolean);
};

const studentId = (student) => student?._id?.toString() || student?.id?.toString() || student?.toString();

const participantsForRide = (ride) => [
    ride.creator,
    ...(ride.passengers || []).map((passenger) => passenger.student)
].filter((student) => student && typeof student === "object");

const participantsForRides = (rides) => [...new Map(
    rides.flatMap(participantsForRide)
        .map((student) => [studentId(student), student])
        .filter(([id]) => id)
).values()];

const compatibleWithTargetRide = (targetRide, sourceRides, groupParticipants) => {
    const targetParticipants = participantsForRide(targetRide);
    const participants = [...new Map(
        [...targetParticipants, ...groupParticipants]
            .map((student) => [studentId(student), student])
            .filter(([id]) => id)
    ).values()];
    if (participants.some((student) => !student.gender)) return false;
    if (
        (targetRide.genderPreference === "same_gender" ||
            sourceRides.some((ride) => ride.genderPreference === "same_gender")) &&
        new Set(participants.map((student) => student.gender)).size > 1
    ) return false;

    for (let firstIndex = 0; firstIndex < participants.length; firstIndex += 1) {
        for (let secondIndex = firstIndex + 1; secondIndex < participants.length; secondIndex += 1) {
            const first = participants[firstIndex];
            const second = participants[secondIndex];
            if (
                first.gender !== second.gender &&
                (first.genderConnectionPreference === "same_gender" ||
                    second.genderConnectionPreference === "same_gender")
            ) return false;
        }
    }
    return true;
};

const buildUserSuggestions = (clusters, viewerId, now = new Date(), waitMinutes = 15) => {
    const waitDuration = waitMinutes * 60 * 1000;
    return clusters.map((cluster) => {
        const waitingRides = cluster.rides.filter((ride) => {
            const createdAt = new Date(ride.createdAt).getTime();
            return ride.status === "Open" &&
                ride.createdAt !== undefined &&
                ride.createdAt !== null &&
                Number.isFinite(ride.passengerCapacity) &&
                ride.passengerCapacity > (ride.passengers || []).length &&
                Number.isFinite(createdAt) &&
                now.getTime() - createdAt >= waitDuration;
        });
        const creatorIds = new Set(waitingRides.map((ride) => studentId(ride.creator)).filter(Boolean));
        if (creatorIds.size < 2) return null;

        const groupParticipants = participantsForRides(waitingRides);
        if (!groupParticipants.some((student) => studentId(student) === viewerId)) return null;

        const suggestions = new Map();
        for (const targetRide of waitingRides) {
            const targetParticipantIds = new Set(
                participantsForRide(targetRide).map(studentId).filter(Boolean)
            );
            const requiredSeats = groupParticipants.filter((student) =>
                !targetParticipantIds.has(studentId(student))
            ).length;
            const availableSeats = targetRide.passengerCapacity - (targetRide.passengers || []).length;
            if (
                requiredSeats > availableSeats ||
                !compatibleWithTargetRide(targetRide, waitingRides, groupParticipants)
            ) continue;
            suggestions.set(rideId(targetRide), targetRide);
        }
        if (!suggestions.size) return null;

        const waitingCluster = describeCluster(cluster.mode, waitingRides);
        return {
            ...waitingCluster,
            members: groupParticipants.map((student) => ({
                id: studentId(student),
                name: student.name || "Student"
            })),
            suggestedRides: [...suggestions.values()]
        };
    }).filter(Boolean);
};

module.exports = {
    buildUserSuggestions,
    clusterRides,
    dbscan,
    getClusteringSettings,
    getTravelDate,
    getTravelDateStart,
    haversineKm,
    hydrateClusterAssignments,
    normalizeLocation,
    participantsForRide,
    validCoordinates
};
