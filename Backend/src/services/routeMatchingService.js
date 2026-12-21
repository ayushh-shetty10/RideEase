const EARTH_RADIUS_METERS = 6371000;
const DEFAULT_CONFIG = {
    overlapThresholdPercent: Number(process.env.RIDE_MATCH_OVERLAP_THRESHOLD) || 60,
    departureWindowMinutes: Number(process.env.RIDE_MATCH_TIME_WINDOW_MINUTES) || 60,
    sampleIntervalMeters: Number(process.env.RIDE_MATCH_SAMPLE_INTERVAL_METERS) || 250,
    maxDistanceMeters: Number(process.env.RIDE_MATCH_MAX_DISTANCE_METERS) || 500,
    timezone: process.env.RIDE_MATCH_TIMEZONE || "Asia/Kolkata"
};
const MAX_SAMPLES_PER_ROUTE = 2000;

const radians = (degrees) => degrees * Math.PI / 180;
const haversineMeters = (first, second) => {
    const latitudeDelta = radians(second[1] - first[1]);
    const longitudeDelta = radians(second[0] - first[0]);
    const value = Math.sin(latitudeDelta / 2) ** 2 +
        Math.cos(radians(first[1])) * Math.cos(radians(second[1])) *
        Math.sin(longitudeDelta / 2) ** 2;
    return EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
};

const validPoint = (point) => Array.isArray(point) &&
    point.length >= 2 &&
    Number.isFinite(point[0]) &&
    Number.isFinite(point[1]) &&
    Math.abs(point[0]) <= 180 &&
    Math.abs(point[1]) <= 90;

const sampleRoute = (geometry, requestedInterval) => {
    if (geometry?.type !== "LineString" || !Array.isArray(geometry.coordinates) ||
        geometry.coordinates.length < 2 || geometry.coordinates.some((point) => !validPoint(point))) {
        return [];
    }

    const points = geometry.coordinates;
    const segmentLengths = [];
    let totalLength = 0;
    for (let index = 1; index < points.length; index += 1) {
        const length = haversineMeters(points[index - 1], points[index]);
        segmentLengths.push(length);
        totalLength += length;
    }
    if (!Number.isFinite(totalLength) || totalLength === 0) return [];

    const interval = Math.max(requestedInterval, totalLength / (MAX_SAMPLES_PER_ROUTE - 1));
    const distances = [];
    for (let distance = 0; distance < totalLength; distance += interval) distances.push(distance);
    distances.push(totalLength);

    const samples = [];
    let segmentIndex = 0;
    let segmentStartDistance = 0;
    for (const distance of distances) {
        while (
            segmentIndex < segmentLengths.length - 1 &&
            segmentStartDistance + segmentLengths[segmentIndex] < distance
        ) {
            segmentStartDistance += segmentLengths[segmentIndex];
            segmentIndex += 1;
        }
        const segmentLength = segmentLengths[segmentIndex];
        const fraction = segmentLength
            ? Math.min(1, (distance - segmentStartDistance) / segmentLength)
            : 0;
        const start = points[segmentIndex];
        const end = points[segmentIndex + 1];
        samples.push({
            coordinate: [
                start[0] + (end[0] - start[0]) * fraction,
                start[1] + (end[1] - start[1]) * fraction
            ],
            distance
        });
    }
    return samples;
};

const projectPointToRoute = (point, geometry) => {
    if (!validPoint(point) || geometry?.type !== "LineString" ||
        !Array.isArray(geometry.coordinates) || geometry.coordinates.length < 2) return null;
    let segmentStartDistance = 0;
    let nearest = null;
    for (let index = 1; index < geometry.coordinates.length; index += 1) {
        const start = geometry.coordinates[index - 1];
        const end = geometry.coordinates[index];
        if (!validPoint(start) || !validPoint(end)) return null;
        const origin = projectedMeters(start, start);
        const startXy = projectedMeters(start, start);
        const endXy = projectedMeters(end, start);
        const pointXy = projectedMeters(point, start);
        const dx = endXy.x - startXy.x;
        const dy = endXy.y - startXy.y;
        const lengthSquared = dx * dx + dy * dy;
        if (!lengthSquared) continue;
        const fraction = Math.max(0, Math.min(1,
            ((pointXy.x - startXy.x) * dx + (pointXy.y - startXy.y) * dy) / lengthSquared
        ));
        const longitude = start[0] + (end[0] - start[0]) * fraction;
        const latitude = start[1] + (end[1] - start[1]) * fraction;
        const projectedPoint = [longitude, latitude];
        const distance = haversineMeters(point, projectedPoint);
        const progress = segmentStartDistance + haversineMeters(start, projectedPoint);
        if (!nearest || distance < nearest.distanceMeters) {
            nearest = { distanceMeters: distance, progressMeters: progress, projectedPoint };
        }
        segmentStartDistance += haversineMeters(start, end);
    }
    return nearest;
};

const projectedMeters = ([longitude, latitude], origin) => ({
    x: (longitude - origin[0]) * 111320 * Math.cos(radians(origin[1])),
    y: (latitude - origin[1]) * 110540
});

const cellKey = (x, y) => `${x}:${y}`;
const buildSpatialIndex = (samples, cellSize, origin) => {
    const cells = new Map();
    samples.forEach((sample, index) => {
        const projected = projectedMeters(sample.coordinate, origin);
        const key = cellKey(Math.floor(projected.x / cellSize), Math.floor(projected.y / cellSize));
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(index);
    });
    return cells;
};

const nearestSample = (coordinate, samples, index, cellSize, maxDistance, origin) => {
    const projected = projectedMeters(coordinate, origin);
    const xCell = Math.floor(projected.x / cellSize);
    const yCell = Math.floor(projected.y / cellSize);
    let nearestIndex = -1;
    let nearestDistance = Infinity;
    for (let x = xCell - 1; x <= xCell + 1; x += 1) {
        for (let y = yCell - 1; y <= yCell + 1; y += 1) {
            for (const candidateIndex of index.get(cellKey(x, y)) || []) {
                const distance = haversineMeters(coordinate, samples[candidateIndex].coordinate);
                if (distance < nearestDistance) {
                    nearestDistance = distance;
                    nearestIndex = candidateIndex;
                }
            }
        }
    }
    return nearestDistance <= maxDistance ? { index: nearestIndex, distance: nearestDistance } : null;
};

const compareRouteGeometry = (firstGeometry, secondGeometry, config = {}) => {
    const settings = { ...DEFAULT_CONFIG, ...config };
    const first = sampleRoute(firstGeometry, settings.sampleIntervalMeters);
    const second = sampleRoute(secondGeometry, settings.sampleIntervalMeters);
    if (!first.length || !second.length) {
        return {
            firstOverlapPercent: 0,
            secondOverlapPercent: 0,
            similarityPercent: 0,
            directionCompatible: false
        };
    }

    const cellSize = Math.max(settings.maxDistanceMeters, 100);
    const origin = first[0].coordinate;
    const secondIndex = buildSpatialIndex(second, cellSize, origin);
    const firstIndex = buildSpatialIndex(first, cellSize, origin);
    const firstMatches = first.map((sample) =>
        nearestSample(sample.coordinate, second, secondIndex, cellSize, settings.maxDistanceMeters, origin)
    );
    const secondMatches = second.map((sample) =>
        nearestSample(sample.coordinate, first, firstIndex, cellSize, settings.maxDistanceMeters, origin)
    );
    const matchedPairs = firstMatches
        .map((match, firstIndexValue) => match ? [firstIndexValue, match.index] : null)
        .filter(Boolean);

    let forwardSteps = 0;
    let backwardSteps = 0;
    for (let index = 1; index < matchedPairs.length; index += 1) {
        const delta = matchedPairs[index][1] - matchedPairs[index - 1][1];
        if (delta > 0) forwardSteps += 1;
        if (delta < 0) backwardSteps += 1;
    }
    const directionalSteps = forwardSteps + backwardSteps;
    const directionCompatible = directionalSteps > 0 &&
        forwardSteps / directionalSteps >= 0.6;
    const firstOverlapPercent = firstMatches.filter(Boolean).length / first.length * 100;
    const secondOverlapPercent = secondMatches.filter(Boolean).length / second.length * 100;

    return {
        firstOverlapPercent,
        secondOverlapPercent,
        similarityPercent: Math.min(firstOverlapPercent, secondOverlapPercent),
        directionCompatible
    };
};

const dateKey = (value, timezone) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    const parts = new Intl.DateTimeFormat("en", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(date);
    const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${fields.year}-${fields.month}-${fields.day}`;
};

const idOf = (value) => value?._id?.toString?.() || value?.id?.toString?.() || value?.toString?.();
const hasCapacity = (ride) => Number.isFinite(ride.passengerCapacity) && ride.passengerCapacity > 0;

const mutuallyGenderCompatible = (first, second) => {
    if (first.genderPreference !== "same_gender" && second.genderPreference !== "same_gender") return true;
    const firstGender = first.creator?.gender;
    const secondGender = second.creator?.gender;
    return Boolean(firstGender && secondGender && firstGender === secondGender);
};

const findPotentialMatches = (ride, candidates, config = {}) => {
    const settings = { ...DEFAULT_CONFIG, ...config };
    const departureAt = new Date(ride.departureAt).getTime();
    if (
        ride.status !== "Open" ||
        !hasCapacity(ride) ||
        !ride.routeGeometry ||
        Number.isNaN(departureAt)
    ) return [];

    return candidates
        .filter((candidate) => {
            if (
                idOf(candidate) === idOf(ride) ||
                idOf(candidate.creator) === idOf(ride.creator) ||
                candidate.status !== "Open" ||
                !hasCapacity(candidate) ||
                !candidate.routeGeometry ||
                !mutuallyGenderCompatible(ride, candidate)
            ) return false;
            if (dateKey(candidate.departureAt, settings.timezone) !== dateKey(ride.departureAt, settings.timezone)) {
                return false;
            }
            return Math.abs(new Date(candidate.departureAt).getTime() - departureAt) <=
                settings.departureWindowMinutes * 60 * 1000;
        })
        .map((candidate) => ({
            ride: candidate,
            ...compareRouteGeometry(ride.routeGeometry, candidate.routeGeometry, settings)
        }))
        .filter((match) => match.directionCompatible && match.similarityPercent >= settings.overlapThresholdPercent)
        .sort((first, second) => second.similarityPercent - first.similarityPercent);
};

module.exports = {
    compareRouteGeometry,
    findPotentialMatches,
    mutuallyGenderCompatible,
    sampleRoute,
    haversineMeters,
    projectPointToRoute
};
