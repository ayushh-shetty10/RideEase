const test = require("node:test");
const assert = require("node:assert/strict");
const {
    clusterRides,
    dbscan,
    buildUserSuggestions,
    getTravelDate,
    getTravelDateStart,
    haversineKm,
    hydrateClusterAssignments,
    normalizeLocation
} = require("./demandClusteringService");

const settings = {
    epsilon: 1,
    minPoints: 2,
    locationRadiusKm: 5,
    timeWindowMinutes: 60,
    highDemandThreshold: 4
};

const ride = (id, source, destination, departureAt, coordinates = {}) => ({
    _id: id,
    source,
    destination,
    status: "Open",
    passengerCapacity: 4,
    passengers: [],
    departureAt: new Date(departureAt),
    sourceCoordinates: coordinates.source,
    destinationCoordinates: coordinates.destination
});

test("DBSCAN groups nearby points and reports outliers as noise", () => {
    const result = dbscan([0, 0.2, 10], 0.5, 2, (first, second) => Math.abs(first - second));
    assert.deepEqual(result.clusters, [[0, 0.2]]);
    assert.deepEqual(result.noise, [10]);
});

test("coordinate clusters require close origins, destinations, and same-day times", () => {
    const coords = { source: [77.5, 12.9], destination: [77.6, 12.95] };
    const clusters = clusterRides([
        ride("a", "Origin", "Destination", "2026-12-20T08:00:00Z", coords),
        ride("b", "Origin", "Destination", "2026-12-20T08:30:00Z", { source: [77.501, 12.9], destination: [77.601, 12.95] }),
        ride("c", "Origin", "Other destination", "2026-12-20T08:15:00Z", { source: [77.5, 12.9], destination: [77.8, 12.95] }),
        ride("d", "Origin", "Destination", "2026-12-21T08:10:00Z", coords)
    ], settings);

    assert.equal(clusters.length, 1);
    assert.equal(clusters[0].mode, "coordinates");
    assert.deepEqual(clusters[0].rides.map((item) => item._id), ["a", "b"]);
});

test("coordinate clusters reject distant origins, destinations, and departures outside the time window", () => {
    const base = { source: [77.5, 12.9], destination: [77.6, 12.95] };
    const clusters = clusterRides([
        ride("base", "Origin", "Destination", "2026-12-20T08:00:00Z", base),
        ride("far-origin", "Origin", "Destination", "2026-12-20T08:10:00Z", { source: [77.7, 12.9], destination: base.destination }),
        ride("far-destination", "Origin", "Destination", "2026-12-20T08:10:00Z", { source: base.source, destination: [77.8, 12.95] }),
        ride("far-time", "Origin", "Destination", "2026-12-20T10:00:00Z", base)
    ], settings);
    assert.equal(clusters.length, 0);
});

test("fallback clusters only normalized identical routes on the same date and within the time window", () => {
    const clusters = clusterRides([
        ride("a", " Nagarbhavi  ", "Majestic", "2026-12-20T08:00:00Z"),
        ride("b", "nagarbhavi", "  MAJESTIC ", "2026-12-20T08:45:00Z"),
        ride("c", "Nagarbhavi", "Airport", "2026-12-20T08:20:00Z"),
        ride("d", "Nagarbhavi", "Majestic", "2026-12-21T08:10:00Z"),
        ride("e", "Nagarbhavi", "Majestic", "2026-12-20T10:00:00Z")
    ], settings);

    assert.equal(clusters.length, 1);
    assert.equal(clusters[0].mode, "location-name-fallback");
    assert.deepEqual(clusters[0].rides.map((item) => item._id), ["a", "b"]);
    assert.equal(normalizeLocation(" Nagarbhavi   Main Road "), "nagarbhavi main road");
});

test("travel-day grouping and date boundaries honor the configured travel timezone", () => {
    const first = ride("a", "Origin", "Destination", "2026-12-19T20:00:00Z");
    const second = ride("b", "Origin", "Destination", "2026-12-19T20:45:00Z");
    const clusters = clusterRides([first, second], settings);
    assert.equal(getTravelDate(first.departureAt), "2026-12-20");
    assert.equal(clusters.length, 1);
    assert.equal(getTravelDateStart("2026-12-20").toISOString(), "2026-12-19T18:30:00.000Z");
});

test("invalid coordinates fall back to names and coordinates use haversine kilometres", () => {
    const clusters = clusterRides([
        ride("a", "Same source", "Same destination", "2026-12-20T08:00:00Z", { source: [999, 12], destination: [77, 12] }),
        ride("b", "same source", "same destination", "2026-12-20T08:10:00Z")
    ], settings);
    assert.equal(clusters[0].mode, "location-name-fallback");
    assert.ok(haversineKm([0, 0], [1, 0]) > 100 && haversineKm([0, 0], [1, 0]) < 120);
});

test("cancelled and completed rides do not enter clusters", () => {
    const first = ride("a", "Origin", "Destination", "2026-12-20T08:00:00Z");
    const second = ride("b", "Origin", "Destination", "2026-12-20T08:10:00Z");
    const clusters = clusterRides([
        first,
        { ...second, status: "Cancelled" },
        { ...second, _id: "completed", status: "Completed" }
    ], settings);
    assert.equal(clusters.length, 0);
});

test("cached cluster assignments are hydrated with the latest ride documents", () => {
    const first = ride("a", "Origin", "Destination", "2026-12-20T08:00:00Z");
    const second = ride("b", "Origin", "Destination", "2026-12-20T08:10:00Z");
    const originalCluster = clusterRides([first, second], settings)[0];
    const latestFirst = { ...first, passengers: [{ student: "new-passenger" }] };
    const latestSecond = { ...second };
    const hydrated = hydrateClusterAssignments(
        [{ mode: originalCluster.mode, rideIds: originalCluster.rides.map((item) => item._id) }],
        [latestFirst, latestSecond]
    );
    assert.equal(hydrated[0].rides[0], latestFirst);
    assert.equal(hydrated[0].rides[0].passengers.length, 1);
});

test("suggestions wait for similar open rides and require one ride to fit every group", () => {
    const now = new Date("2026-12-20T08:30:00Z");
    const maleStudent = (id) => ({
        _id: id,
        name: id,
        gender: "male",
        genderConnectionPreference: "any_gender"
    });
    const firstRide = {
        _id: "first",
        source: "Origin",
        destination: "Destination",
        departureAt: new Date("2026-12-20T09:00:00Z"),
        status: "Open",
        passengerCapacity: 3,
        passengers: [{ student: maleStudent("passenger") }],
        creator: maleStudent("viewer"),
        genderPreference: "any_gender",
        createdAt: new Date("2026-12-20T08:00:00Z")
    };
    const secondRide = {
        _id: "second",
        source: "Origin",
        destination: "Destination",
        departureAt: new Date("2026-12-20T09:20:00Z"),
        status: "Open",
        passengerCapacity: 2,
        passengers: [],
        creator: maleStudent("second-owner"),
        genderPreference: "any_gender",
        createdAt: new Date("2026-12-20T08:10:00Z")
    };
    const cluster = { id: "cluster-test", mode: "location-name-fallback", requestCount: 2, rides: [firstRide, secondRide] };

    assert.equal(buildUserSuggestions([cluster], "viewer", now, 60).length, 0);
    assert.equal(buildUserSuggestions([cluster], "not-a-member", now, 15).length, 0);
    const suggestions = buildUserSuggestions([cluster], "viewer", now, 15);
    assert.equal(suggestions.length, 1);
    assert.deepEqual(suggestions[0].suggestedRides.map((item) => item._id), ["first", "second"]);
    assert.equal(suggestions[0].members.length, 3);
    assert.equal(buildUserSuggestions([cluster], "passenger", now, 15).length, 1);

    firstRide.passengerCapacity = 4;
    firstRide.passengers.push(
        { student: maleStudent("first-passenger-two") },
        { student: maleStudent("first-passenger-three") }
    );
    secondRide.passengers.push(
        { student: maleStudent("second-passenger-one") },
        { student: maleStudent("second-passenger-two") }
    );
    secondRide.passengerCapacity = 3;
    assert.equal(buildUserSuggestions([cluster], "viewer", now, 15).length, 0);

    firstRide.passengers = [{ student: maleStudent("passenger") }];
    secondRide.passengers = [];
    secondRide.passengerCapacity = 2;
    firstRide.passengerCapacity = 3;
    secondRide.creator.gender = "female";
    firstRide.genderPreference = "same_gender";
    assert.equal(buildUserSuggestions([cluster], "viewer", now, 15).length, 0);

    firstRide.genderPreference = "any_gender";
    secondRide.creator = firstRide.creator;
    assert.equal(buildUserSuggestions([cluster], "viewer", now, 15).length, 0);
});
