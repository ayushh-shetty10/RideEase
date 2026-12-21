const test = require("node:test");
const assert = require("node:assert/strict");
const { requestNominatim, selectNominatimResult } = require("./geocodingService");
const { calculateRoute, requestOsrm } = require("./osrmService");

const withMockFetch = async (handler, action) => {
    const originalFetch = global.fetch;
    global.fetch = handler;
    try {
        await action();
    } finally {
        global.fetch = originalFetch;
    }
};

const response = (body, ok = true) => ({
    ok,
    json: async () => body
});

test("Nominatim rejects missing and invalid coordinates", async () => {
    await withMockFetch(async () => response([]), async () => {
        await assert.rejects(requestNominatim("not a real place"), { code: "LOCATION_NOT_FOUND" });
    });
    await withMockFetch(async () => response([{
        display_name: "Bad Place, Area, City",
        address: { neighbourhood: "Area", city: "City" },
        lon: "181",
        lat: "2"
    }]), async () => {
        await assert.rejects(
            requestNominatim("Bad Place, Area, City"),
            { code: "INVALID_COORDINATES" }
        );
    });
});

test("Nominatim selects the candidate matching the entered place, area and city", async () => {
    const results = [
        {
            name: "Central Park",
            display_name: "Central Park, Indiranagar, Bengaluru, Karnataka, India",
            address: { neighbourhood: "Indiranagar", city: "Bengaluru", state: "Karnataka" },
            lon: "77.6400",
            lat: "12.9700"
        },
        {
            name: "Central Park",
            display_name: "Central Park, Koramangala, Bengaluru, Karnataka, India",
            address: { neighbourhood: "Koramangala", city: "Bengaluru", state: "Karnataka" },
            lon: "77.6200",
            lat: "12.9350"
        }
    ];
    await withMockFetch(async (url) => {
        assert.equal(new URL(url).searchParams.get("q"), "Central Park, Koramangala, Bengaluru");
        assert.equal(new URL(url).searchParams.get("limit"), "5");
        assert.equal(new URL(url).searchParams.get("addressdetails"), "1");
        return response(results);
    }, async () => {
        const result = await requestNominatim("Central Park, Koramangala, Bengaluru");
        assert.deepEqual(result.coordinates, [77.62, 12.935]);
        assert.match(result.displayName, /Koramangala/);
    });
});

test("Nominatim asks for a more specific place only when equally relevant candidates remain", () => {
    const candidate = (longitude) => ({
        name: "Central Park",
        display_name: "Central Park, Koramangala, Bengaluru, Karnataka, India",
        address: { neighbourhood: "Koramangala", city: "Bengaluru", state: "Karnataka" },
        lon: String(longitude),
        lat: "12.9350"
    });
    assert.throws(
        () => selectNominatimResult(
            "Central Park, Koramangala, Bengaluru",
            [candidate(77.62), candidate(77.63)]
        ),
        { code: "LOCATION_AMBIGUOUS" }
    );
    assert.throws(
        () => selectNominatimResult("Central Park, Bengaluru", [candidate(77.62)]),
        { code: "LOCATION_CONTEXT_REQUIRED" }
    );
});

test("Nominatim maps provider failures to a retryable service error", async () => {
    await withMockFetch(async () => response({}, false), async () => {
        await assert.rejects(requestNominatim("temporary error"), { code: "GEOCODING_UNAVAILABLE" });
    });
});

test("OSRM returns route geometry and rejects no-route or unavailable responses", async () => {
    const osrmRoute = {
        code: "Ok",
        routes: [{
            geometry: { type: "LineString", coordinates: [[77.5, 12.9], [77.6, 13]] },
            distance: 1000,
            duration: 120
        }]
    };
    await withMockFetch(async () => response(osrmRoute), async () => {
        const result = await requestOsrm([77.5, 12.9], [77.6, 13]);
        assert.equal(result.geometry.type, "LineString");
        assert.equal(result.distanceMeters, 1000);
        assert.equal(result.durationSeconds, 120);
        assert.equal(result.provider, "osrm");
    });
    await withMockFetch(async () => response({ code: "NoRoute", routes: [] }), async () => {
        await assert.rejects(requestOsrm([77.5, 12.9], [77.6, 13]), { code: "NO_ROUTE" });
    });
    await withMockFetch(async () => response({}, false), async () => {
        await assert.rejects(requestOsrm([77.5, 12.9], [77.6, 13]), { code: "ROUTING_UNAVAILABLE" });
    });
});

test("invalid coordinates are rejected before route-cache or network access", async () => {
    await assert.rejects(calculateRoute([181, 0], [77.6, 13]), { code: "INVALID_COORDINATES" });
});
