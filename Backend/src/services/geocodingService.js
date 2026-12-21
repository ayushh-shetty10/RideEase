const GeocodeCache = require("../models/GeocodeCache");
const ExternalRequestQueue = require("./externalRequestQueue");

const queue = new ExternalRequestQueue();
const MODE = process.env.GEOSPATIAL_MODE || "live";
const PROVIDER = process.env.GEOCODING_PROVIDER || "nominatim";
const REQUEST_TIMEOUT_MS = 8000;

const mockLocations = new Map([
    ["global academy of technology", [77.4963, 12.9085]],
    ["gat", [77.4963, 12.9085]],
    ["nagarbhavi", [77.4925, 12.9588]],
    ["majestic bus station", [77.5729, 12.9767]],
    ["kempegowda bus station", [77.5729, 12.9767]],
    ["basavanagudi", [77.5681, 12.9422]],
    ["jayanagar", [77.5838, 12.9250]]
]);

const normalizeQuery = (query) => query.trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
const normalizeSearchText = (value) => String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("en")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
const splitLocationQuery = (query) => {
    if (typeof query !== "string") return [];
    return query.split(",").map((part) => part.trim()).filter(Boolean);
};
const validCoordinates = (coordinates) => Array.isArray(coordinates) &&
    coordinates.length === 2 &&
    Number.isFinite(coordinates[0]) &&
    Number.isFinite(coordinates[1]) &&
    coordinates[0] >= -180 && coordinates[0] <= 180 &&
    coordinates[1] >= -90 && coordinates[1] <= 90;

const selectNominatimResult = (query, results) => {
    const [place, area, city] = splitLocationQuery(query);
    if (splitLocationQuery(query).length !== 3) {
        const error = new Error("Enter the location as place or landmark, area, city (separated by commas).");
        error.code = "LOCATION_CONTEXT_REQUIRED";
        throw error;
    }

    const normalizedParts = [place, area, city].map(normalizeSearchText);
    const ranked = results.map((result) => {
        const displayName = result.display_name || "";
        const normalizedDisplayName = normalizeSearchText(displayName);
        const address = result.address && typeof result.address === "object" ? result.address : {};
        const addressEntries = Object.entries(address).map(([key, value]) => [
            key,
            normalizeSearchText(value)
        ]);
        const addressText = addressEntries.map(([, value]) => value).join(" ");
        const placeName = normalizeSearchText(
            typeof result.name === "string" ? result.name : result.namedetails?.name
        );
        const [normalizedPlace, normalizedArea, normalizedCity] = normalizedParts;
        const placeMatches = (placeName && placeName.includes(normalizedPlace)) ||
            normalizedDisplayName.includes(normalizedPlace);
        const areaMatches = addressText.includes(normalizedArea) ||
            normalizedDisplayName.includes(normalizedArea);
        const cityAddressFields = new Set([
            "city", "town", "village", "municipality", "county", "state_district", "state"
        ]);
        const cityMatches = addressEntries.some(([key, value]) =>
            cityAddressFields.has(key) && value.includes(normalizedCity)
        ) || normalizedDisplayName.includes(normalizedCity);

        if (!placeMatches || !areaMatches || !cityMatches) return null;

        const score =
            (placeName === normalizedPlace ? 8 : placeName.includes(normalizedPlace) ? 5 : 2) +
            (addressEntries.some(([key, value]) =>
                ["suburb", "neighbourhood", "quarter", "city_district", "residential"].includes(key) &&
                value.includes(normalizedArea)
            ) ? 5 : 2) +
            (addressEntries.some(([key, value]) =>
                cityAddressFields.has(key) && value.includes(normalizedCity)
            ) ? 5 : 2);

        return { result, score, coordinates: [Number(result.lon), Number(result.lat)] };
    }).filter((candidate) => candidate && validCoordinates(candidate.coordinates))
        .sort((first, second) => second.score - first.score);

    if (!ranked.length && results.every((result) =>
        !validCoordinates([Number(result.lon), Number(result.lat)])
    )) {
        const error = new Error("The location service returned invalid coordinates.");
        error.code = "INVALID_COORDINATES";
        throw error;
    }
    if (!ranked.length) {
        const error = new Error("No result matched all three parts. Check the place, area and city spelling and try again.");
        error.code = "LOCATION_NOT_FOUND";
        throw error;
    }

    const best = ranked[0];
    const equallyRanked = ranked.filter((candidate) => candidate.score === best.score);
    const distinctCoordinates = new Set(equallyRanked.map((candidate) =>
        candidate.coordinates.map((coordinate) => coordinate.toFixed(6)).join(",")
    ));
    if (distinctCoordinates.size > 1) {
        const error = new Error("More than one place matches that name, area and city. Add a more specific landmark or street in the first part.");
        error.code = "LOCATION_AMBIGUOUS";
        throw error;
    }
    return {
        coordinates: best.coordinates,
        displayName: best.result.display_name || query,
        provider: "nominatim"
    };
};

const requestNominatim = async (query) => {
    if (PROVIDER !== "nominatim") {
        throw new Error(`Unsupported geocoding provider "${PROVIDER}".`);
    }
    const baseUrl = process.env.NOMINATIM_BASE_URL || "https://nominatim.openstreetmap.org";
    const url = new URL("/search", baseUrl);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "5");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("q", query);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
        const contact = process.env.NOMINATIM_CONTACT?.trim();
        const userAgentName = process.env.NOMINATIM_USER_AGENT || "RideEase/1.0";
        const userAgent = contact && !userAgentName.includes(contact)
            ? `${userAgentName} (${contact})`
            : userAgentName;
        const response = await fetch(url, {
            headers: { "User-Agent": userAgent },
            signal: controller.signal
        });
        if (!response.ok) {
            const error = new Error("OpenStreetMap geocoding is temporarily unavailable.");
            error.code = "GEOCODING_UNAVAILABLE";
            throw error;
        }

        const results = await response.json();
        if (!Array.isArray(results) || results.length === 0) {
            const error = new Error("Location was not found. Check the name and try adding its area or city.");
            error.code = "LOCATION_NOT_FOUND";
            throw error;
        }
        return selectNominatimResult(query, results);
    } catch (error) {
        if (error.name === "AbortError") {
            const timeoutError = new Error("OpenStreetMap geocoding timed out. Please try again later.");
            timeoutError.code = "GEOCODING_UNAVAILABLE";
            throw timeoutError;
        }
        if (error.code) throw error;
        const unavailable = new Error("OpenStreetMap geocoding is temporarily unavailable. Please try again later.");
        unavailable.code = "GEOCODING_UNAVAILABLE";
        throw unavailable;
    } finally {
        clearTimeout(timeout);
    }
};

const geocodeLocation = async (location) => {
    if (!["mock", "live"].includes(MODE)) {
        throw new Error("GEOSPATIAL_MODE must be set to mock or live.");
    }
    if (MODE === "live" && PROVIDER !== "nominatim") {
        throw new Error(`Unsupported geocoding provider "${PROVIDER}".`);
    }
    if (typeof location !== "string" || !location.trim()) {
        const error = new Error("Enter a valid location name.");
        error.code = "LOCATION_NOT_FOUND";
        throw error;
    }
    const query = location.trim().replace(/\s+/g, " ");
    const locationParts = splitLocationQuery(query);
    if (MODE === "live" && locationParts.length !== 3) {
        const error = new Error("Enter the location as place or landmark, area, city (separated by commas).");
        error.code = "LOCATION_CONTEXT_REQUIRED";
        throw error;
    }
    const normalizedQuery = normalizeQuery(query);
    const activeProvider = MODE === "mock" ? "mock" : PROVIDER;
    const cached = await GeocodeCache.findOne({ normalizedQuery, provider: activeProvider }).lean();
    if (cached) {
        return {
            coordinates: cached.coordinates,
            displayName: cached.displayName || cached.displayQuery,
            provider: cached.provider
        };
    }

    if (MODE === "mock") {
        const coordinates = mockLocations.get(normalizedQuery) ||
            mockLocations.get(normalizeQuery(locationParts[0] || query));
        if (!coordinates) {
            const error = new Error(`No mock location fixture exists for "${query}". Use a listed sample location or configure live geocoding.`);
            error.code = "LOCATION_NOT_FOUND";
            throw error;
        }
        const result = { coordinates, displayName: query, provider: "mock" };
        await GeocodeCache.findOneAndUpdate(
            { normalizedQuery, provider: activeProvider },
            { $setOnInsert: { normalizedQuery, displayQuery: query, ...result } },
            { upsert: true, new: true }
        );
        return result;
    }
    if (MODE !== "live") {
        throw new Error("GEOSPATIAL_MODE must be set to mock or live.");
    }

    return queue.enqueue(normalizedQuery, async () => {
        const concurrentCacheHit = await GeocodeCache.findOne({
            normalizedQuery,
            provider: activeProvider
        }).lean();
        if (concurrentCacheHit) {
            return {
                coordinates: concurrentCacheHit.coordinates,
                displayName: concurrentCacheHit.displayName || concurrentCacheHit.displayQuery,
                provider: concurrentCacheHit.provider
            };
        }
        const result = await requestNominatim(query);
        await GeocodeCache.findOneAndUpdate(
            { normalizedQuery, provider: activeProvider },
            { $setOnInsert: { normalizedQuery, displayQuery: query, ...result } },
            { upsert: true, new: true }
        );
        return result;
    });
};

const suggestionCache = new Map();
const SUGGESTION_CACHE_MS = 30 * 60 * 1000;
const MAX_SUGGESTIONS = 5;

const toPlaceSuggestions = (results) => {
    const seen = new Set();
    const suggestions = [];
    for (const result of Array.isArray(results) ? results : []) {
        const coordinates = [Number(result.lon), Number(result.lat)];
        if (!validCoordinates(coordinates)) continue;
        const key = coordinates.map((coordinate) => coordinate.toFixed(4)).join(",");
        if (seen.has(key)) continue;
        seen.add(key);
        suggestions.push({
            displayName: result.display_name || result.name || "Unnamed place",
            coordinates
        });
        if (suggestions.length === MAX_SUGGESTIONS) break;
    }
    return suggestions;
};

const requestNominatimSuggestions = async (query) => {
    if (PROVIDER !== "nominatim") {
        throw new Error(`Unsupported geocoding provider "${PROVIDER}".`);
    }
    const baseUrl = process.env.NOMINATIM_BASE_URL || "https://nominatim.openstreetmap.org";
    const url = new URL("/search", baseUrl);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", String(MAX_SUGGESTIONS));
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("countrycodes", "in");
    url.searchParams.set("viewbox", "77.35,13.20,77.85,12.75");
    url.searchParams.set("bounded", "0");
    url.searchParams.set("q", query);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
        const contact = process.env.NOMINATIM_CONTACT?.trim();
        const userAgentName = process.env.NOMINATIM_USER_AGENT || "RideEase/1.0";
        const userAgent = contact && !userAgentName.includes(contact)
            ? `${userAgentName} (${contact})`
            : userAgentName;
        const response = await fetch(url, {
            headers: { "User-Agent": userAgent },
            signal: controller.signal
        });
        if (!response.ok) {
            const error = new Error("OpenStreetMap geocoding is temporarily unavailable.");
            error.code = "GEOCODING_UNAVAILABLE";
            throw error;
        }
        const results = await response.json();
        return toPlaceSuggestions(results);
    } catch (error) {
        if (error.name === "AbortError") {
            const timeoutError = new Error("OpenStreetMap geocoding timed out. Please try again later.");
            timeoutError.code = "GEOCODING_UNAVAILABLE";
            throw timeoutError;
        }
        if (error.code) throw error;
        const unavailable = new Error("OpenStreetMap geocoding is temporarily unavailable. Please try again later.");
        unavailable.code = "GEOCODING_UNAVAILABLE";
        throw unavailable;
    } finally {
        clearTimeout(timeout);
    }
};

const suggestPlaces = async (query) => {
    if (typeof query !== "string" || query.trim().length < 2) return [];
    const normalizedQuery = normalizeQuery(query);
    const cached = suggestionCache.get(normalizedQuery);
    if (cached && cached.expiresAt > Date.now()) return cached.suggestions;

    if (MODE === "mock") {
        const needle = normalizeSearchText(normalizedQuery);
        const suggestions = [...mockLocations.entries()]
            .filter(([name]) => name.includes(needle) || needle.includes(name))
            .slice(0, MAX_SUGGESTIONS)
            .map(([name, coordinates]) => ({ displayName: name, coordinates }));
        suggestionCache.set(normalizedQuery, { suggestions, expiresAt: Date.now() + SUGGESTION_CACHE_MS });
        return suggestions;
    }

    return queue.enqueue(`suggestion:${normalizedQuery}`, async () => {
        const fresh = suggestionCache.get(normalizedQuery);
        if (fresh && fresh.expiresAt > Date.now()) return fresh.suggestions;
        const suggestions = await requestNominatimSuggestions(query.trim());
        suggestionCache.set(normalizedQuery, { suggestions, expiresAt: Date.now() + SUGGESTION_CACHE_MS });
        return suggestions;
    });
};

module.exports = {
    geocodeLocation,
    normalizeQuery,
    requestNominatim,
    selectNominatimResult,
    splitLocationQuery,
    suggestPlaces,
    toPlaceSuggestions,
    validCoordinates
};
