const RouteCache = require("../models/RouteCache");
const ExternalRequestQueue = require("./externalRequestQueue");
const { validCoordinates } = require("./geocodingService");

const queue = new ExternalRequestQueue();
const MODE = process.env.GEOSPATIAL_MODE || "mock";
const REQUEST_TIMEOUT_MS = 10000;
const routeKeyFor = (source, destination) => {
    const providerKey = MODE === "mock"
        ? "mock"
        : `osrm:${process.env.OSRM_BASE_URL || "https://router.project-osrm.org"}`;
    return `${providerKey}|${source[0]},${source[1]};${destination[0]},${destination[1]}`;
};

const haversineMeters = (first, second) => {
    const radians = (degrees) => degrees * Math.PI / 180;
    const latitudeDelta = radians(second[1] - first[1]);
    const longitudeDelta = radians(second[0] - first[0]);
    const value = Math.sin(latitudeDelta / 2) ** 2 +
        Math.cos(radians(first[1])) * Math.cos(radians(second[1])) *
        Math.sin(longitudeDelta / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
};

const requestOsrm = async (source, destination) => {
    const baseUrl = process.env.OSRM_BASE_URL || "https://router.project-osrm.org";
    const url = new URL(
        `/route/v1/driving/${source[0]},${source[1]};${destination[0]},${destination[1]}`,
        baseUrl
    );
    url.searchParams.set("overview", "full");
    url.searchParams.set("geometries", "geojson");
    url.searchParams.set("steps", "false");
    url.searchParams.set("alternatives", "false");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
            const error = new Error("OSRM routing is temporarily unavailable.");
            error.code = "ROUTING_UNAVAILABLE";
            throw error;
        }
        const result = await response.json();
        const route = result?.code === "Ok" ? result.routes?.[0] : null;
        const coordinates = route?.geometry?.coordinates;
        if (
            !Array.isArray(coordinates) ||
            coordinates.length < 2 ||
            coordinates.some((point) => !validCoordinates(point)) ||
            !Number.isFinite(route.distance) ||
            !Number.isFinite(route.duration)
        ) {
            const error = new Error(
                result?.code === "NoRoute"
                    ? "No driving route was found between those locations."
                    : "OSRM returned an invalid route. Please try again later."
            );
            error.code = result?.code === "NoRoute" ? "NO_ROUTE" : "ROUTING_UNAVAILABLE";
            throw error;
        }
        return {
            geometry: { type: "LineString", coordinates },
            distanceMeters: route.distance,
            durationSeconds: route.duration,
            provider: "osrm"
        };
    } catch (error) {
        if (error.name === "AbortError") {
            const timeoutError = new Error("OSRM routing timed out. Stored routes remain available; try again later.");
            timeoutError.code = "ROUTING_UNAVAILABLE";
            throw timeoutError;
        }
        if (error.code) throw error;
        const unavailable = new Error("OSRM routing is temporarily unavailable. Stored routes remain available; try again later.");
        unavailable.code = "ROUTING_UNAVAILABLE";
        throw unavailable;
    } finally {
        clearTimeout(timeout);
    }
};

const calculateRoute = async (source, destination) => {
    if (!["mock", "live"].includes(MODE)) {
        throw new Error("GEOSPATIAL_MODE must be set to mock or live.");
    }
    if (!validCoordinates(source) || !validCoordinates(destination)) {
        const error = new Error("Source and destination coordinates are invalid.");
        error.code = "INVALID_COORDINATES";
        throw error;
    }
    const routeKey = routeKeyFor(source, destination);
    const cached = await RouteCache.findOne({ routeKey }).lean();
    if (cached) {
        return {
            geometry: cached.geometry,
            distanceMeters: cached.distanceMeters,
            durationSeconds: cached.durationSeconds,
            provider: cached.provider,
            routeKey
        };
    }

    const storeRoute = async (route) => {
        await RouteCache.findOneAndUpdate(
            { routeKey },
            { $setOnInsert: { routeKey, ...route } },
            { upsert: true, new: true }
        );
        return { ...route, routeKey };
    };

    if (MODE === "mock") {
        const distanceMeters = haversineMeters(source, destination);
        const route = {
            geometry: { type: "LineString", coordinates: [source, destination] },
            distanceMeters,
            durationSeconds: distanceMeters / 8.33,
            provider: "mock"
        };
        return storeRoute(route);
    }
    if (MODE !== "live") {
        throw new Error("GEOSPATIAL_MODE must be set to mock or live.");
    }

    return queue.enqueue(routeKey, async () => {
        const concurrentCacheHit = await RouteCache.findOne({ routeKey }).lean();
        if (concurrentCacheHit) {
            return {
                geometry: concurrentCacheHit.geometry,
                distanceMeters: concurrentCacheHit.distanceMeters,
                durationSeconds: concurrentCacheHit.durationSeconds,
                provider: concurrentCacheHit.provider,
                routeKey
            };
        }
        return storeRoute(await requestOsrm(source, destination));
    });
};

module.exports = { calculateRoute, requestOsrm, routeKeyFor };
