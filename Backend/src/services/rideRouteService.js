const { geocodeLocation, validCoordinates } = require("./geocodingService");
const { calculateRoute, routeKeyFor } = require("./osrmService");

const ensureRideRoute = async (ride) => {
    let source = ride.sourceCoordinates;
    let destination = ride.destinationCoordinates;
    let sourceMatchedLocation = ride.sourceMatchedLocation;
    let destinationMatchedLocation = ride.destinationMatchedLocation;
    if (!validCoordinates(source)) {
        const result = await geocodeLocation(ride.source);
        source = result.coordinates;
        sourceMatchedLocation = result.displayName;
    }
    if (!validCoordinates(destination)) {
        const result = await geocodeLocation(ride.destination);
        destination = result.coordinates;
        destinationMatchedLocation = result.displayName;
    }

    const routeKey = routeKeyFor(source, destination);
    if (
        ride.routeGeometry?.type === "LineString" &&
        Array.isArray(ride.routeGeometry.coordinates) &&
        ride.routeGeometry.coordinates.length >= 2 &&
        Number.isFinite(ride.routeDistanceMeters) &&
        Number.isFinite(ride.routeDurationSeconds) &&
        ride.routeCacheKey === routeKey
    ) {
        return { reused: true, provider: ride.routeProvider };
    }

    ride.sourceCoordinates = source;
    ride.destinationCoordinates = destination;
    ride.sourceMatchedLocation = sourceMatchedLocation;
    ride.destinationMatchedLocation = destinationMatchedLocation;
    await ride.save();

    const route = await calculateRoute(source, destination);
    ride.routeGeometry = route.geometry;
    ride.routeDistanceMeters = route.distanceMeters;
    ride.routeDurationSeconds = route.durationSeconds;
    ride.routeCacheKey = route.routeKey;
    ride.routeProvider = route.provider;
    ride.routeCalculatedAt = new Date();
    await ride.save();
    return { reused: false, provider: route.provider };
};

module.exports = { ensureRideRoute };
