const test = require("node:test");
const assert = require("node:assert/strict");
const {
    compareRouteGeometry,
    findPotentialMatches,
    projectPointToRoute,
    haversineMeters
} = require("./routeMatchingService");

const route = (coordinates) => ({ type: "LineString", coordinates });
const sharedRoute = route([[77.49, 12.90], [77.55, 12.96]]);
const partialRoute = route([[77.50, 12.91], [77.54, 12.95]]);
const unrelatedRoute = route([[77.53, 12.90], [77.59, 12.96]]);

const ride = (overrides = {}) => ({
    _id: "ride-a",
    creator: { _id: "student-a", gender: "male" },
    status: "Open",
    departureAt: "2026-12-10T10:00:00+05:30",
    passengerCapacity: 2,
    genderPreference: "any_gender",
    routeGeometry: sharedRoute,
    ...overrides
});

const candidate = (overrides = {}) => ({
    _id: "ride-b",
    creator: { _id: "student-b", gender: "male" },
    status: "Open",
    departureAt: "2026-12-10T10:30:00+05:30",
    passengerCapacity: 1,
    genderPreference: "any_gender",
    routeGeometry: partialRoute,
    ...overrides
});

test("identical routes have full overlap and compatible direction", () => {
    const result = compareRouteGeometry(sharedRoute, sharedRoute);
    assert.equal(result.firstOverlapPercent, 100);
    assert.equal(result.secondOverlapPercent, 100);
    assert.equal(result.similarityPercent, 100);
    assert.equal(result.directionCompatible, true);
});

test("partially overlapping routes report mutual overlap", () => {
    const result = compareRouteGeometry(sharedRoute, partialRoute);
    assert.ok(result.firstOverlapPercent >= 60);
    assert.ok(result.secondOverlapPercent >= 60);
    assert.ok(result.directionCompatible);
});

test("unrelated routes do not meet the overlap threshold", () => {
    const result = compareRouteGeometry(sharedRoute, unrelatedRoute);
    assert.ok(result.similarityPercent < 60);
});

test("the same geometry in opposite directions is rejected", () => {
    const reversed = route([...sharedRoute.coordinates].reverse());
    const result = compareRouteGeometry(sharedRoute, reversed);
    assert.equal(result.similarityPercent, 100);
    assert.equal(result.directionCompatible, false);
});

test("date, time, status, capacity and mutual gender filters are applied", () => {
    assert.equal(findPotentialMatches(ride(), [candidate()]).length, 1);
    assert.equal(findPotentialMatches(ride(), [
        candidate({ departureAt: "2026-12-10T12:00:00+05:30" })
    ]).length, 0);
    assert.equal(findPotentialMatches(ride({
        departureAt: "2026-12-10T23:30:00+05:30"
    }), [
        candidate({ departureAt: "2026-12-11T00:00:00+05:30" })
    ]).length, 0);
    assert.equal(findPotentialMatches(ride(), [candidate({ status: "Full" })]).length, 0);
    assert.equal(findPotentialMatches(ride(), [candidate({ passengerCapacity: 0 })]).length, 0);
    assert.equal(findPotentialMatches(ride({
        genderPreference: "same_gender",
        creator: { _id: "student-a", gender: "male" }
    }), [
        candidate({
            genderPreference: "same_gender",
            creator: { _id: "student-b", gender: "female" }
        })
    ]).length, 0);
});

test("same-gender rides require both creators to satisfy the preference", () => {
    const subject = ride({
        genderPreference: "same_gender",
        creator: { _id: "student-a", gender: "female" }
    });
    const match = candidate({
        genderPreference: "same_gender",
        creator: { _id: "student-b", gender: "female" }
    });
    assert.equal(findPotentialMatches(subject, [match]).length, 1);
});

test("rides with missing or invalid legacy route geometry are ignored safely", () => {
    assert.equal(compareRouteGeometry(null, sharedRoute).similarityPercent, 0);
    assert.equal(findPotentialMatches(ride(), [
        candidate({ routeGeometry: undefined })
    ]).length, 0);
});

const eastRoute = route([[77.50, 12.90], [77.60, 12.90]]);

test("a point on the route projects with forward progress", () => {
    const projection = projectPointToRoute([77.55, 12.9004], eastRoute);
    assert.ok(projection.distanceMeters < 80);
    assert.ok(projection.progressMeters > 1000);
    const end = projectPointToRoute([77.60, 12.90], eastRoute);
    assert.ok(projection.progressMeters < end.progressMeters - 50);
});

test("a point behind the pickup snaps to the route start", () => {
    const behind = projectPointToRoute([77.49, 12.90], eastRoute);
    assert.ok(behind.progressMeters < 50);
    assert.ok(behind.distanceMeters > 500);
});

test("a point beyond the destination snaps to the route end", () => {
    const beyond = projectPointToRoute([77.62, 12.90], eastRoute);
    const end = projectPointToRoute([77.60, 12.90], eastRoute);
    assert.ok(Math.abs(beyond.progressMeters - end.progressMeters) < 1);
    assert.ok(beyond.distanceMeters > 1000);
});

test("a point far from the road is not treated as on the route", () => {
    const offset = projectPointToRoute([77.55, 12.93], eastRoute);
    assert.ok(offset.distanceMeters > 300);
    assert.ok(haversineMeters([77.55, 12.90], [77.55, 12.93]) > 3000);
});

test("missing route geometry does not produce a projection", () => {
    assert.equal(projectPointToRoute([77.55, 12.90], null), null);
});
