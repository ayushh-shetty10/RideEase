const test = require("node:test");
const assert = require("node:assert/strict");
const { allocateFare, fareAtDistance, FARE_RATES } = require("./fareService");

const paise = (rupees) => Math.round(rupees * 100);
const share = (result, id) => result.breakdown.find((item) => item.id === id);

const journey = (category, totalFareRupees) => allocateFare({
    routeDistanceMeters: 20000,
    category,
    totalFareRupees,
    passengerDropOffs: [
        { id: "a", name: "Passenger A", distanceMeters: 8000 },
        { id: "b", name: "Passenger B", distanceMeters: 14000 }
    ]
});

test("Bengaluru default rates stay in one configuration", () => {
    assert.equal(FARE_RATES.economy_cab.baseFareRupees, 100);
    assert.equal(FARE_RATES.economy_cab.perKmRupees, 24);
    assert.equal(FARE_RATES.next_cab.baseFareRupees, 115);
    assert.equal(FARE_RATES.next_cab.perKmRupees, 28);
    assert.equal(FARE_RATES.auto.baseFareRupees, 36);
    assert.equal(FARE_RATES.auto.baseDistanceKm, 2);
    assert.equal(FARE_RATES.auto.perKmRupees, 18);
    assert.equal(fareAtDistance(2000, "auto"), 36);
    assert.equal(fareAtDistance(4000, "economy_cab"), 100);
    assert.equal(fareAtDistance(5000, "next_cab"), 143);
});

test("20 km journey splits each segment among travellers still aboard", () => {
    for (const category of ["economy_cab", "next_cab", "auto"]) {
        const result = journey(category);
        const segment1 = fareAtDistance(8000, category);
        const segment2 = fareAtDistance(14000, category) - segment1;
        const segment3 = fareAtDistance(20000, category) - fareAtDistance(14000, category);
        const expectedA = segment1 / 3;
        const expectedB = segment1 / 3 + segment2 / 2;
        const expectedCreator = segment1 / 3 + segment2 / 2 + segment3;
        assert.ok(Math.abs(share(result, "a").shareRupees - expectedA) < 0.02);
        assert.ok(Math.abs(share(result, "b").shareRupees - expectedB) < 0.02);
        assert.ok(Math.abs(share(result, "creator").shareRupees - expectedCreator) < 0.05);
        assert.equal(paise(result.sumRupees), paise(result.totalFareRupees));
        assert.ok(share(result, "a").shareRupees < share(result, "b").shareRupees);
        assert.ok(share(result, "b").shareRupees < share(result, "creator").shareRupees);
    }
});

test("passengers travelling the full route share the whole fare", () => {
    const result = allocateFare({
        routeDistanceMeters: 10000,
        category: "economy_cab",
        passengerDropOffs: [
            { id: "a", name: "A", distanceMeters: 10000 },
            { id: "b", name: "B", distanceMeters: 10000 }
        ]
    });
    assert.equal(paise(result.sumRupees), paise(result.totalFareRupees));
    assert.ok(Math.abs(share(result, "a").shareRupees - share(result, "b").shareRupees) <= 0.01);
});

test("an agreed fare is scaled and still sums exactly to the entered total", () => {
    const result = journey("economy_cab", 600);
    assert.equal(result.totalFareRupees, 600);
    assert.equal(paise(result.sumRupees), 60000);
    assert.ok(share(result, "a").shareRupees < share(result, "b").shareRupees);
});

test("a passenger who leaves is omitted from the next split", () => {
    const withBoth = journey("economy_cab");
    const afterLeave = allocateFare({
        routeDistanceMeters: 20000,
        category: "economy_cab",
        passengerDropOffs: [{ id: "b", name: "Passenger B", distanceMeters: 14000 }]
    });
    assert.equal(afterLeave.breakdown.some((item) => item.id === "a"), false);
    assert.ok(share(afterLeave, "b").shareRupees > share(withBoth, "b").shareRupees);
    assert.equal(paise(afterLeave.sumRupees), paise(afterLeave.totalFareRupees));
});

test("missing drop-off distance is treated as the creator destination by the caller", () => {
    const result = allocateFare({
        routeDistanceMeters: 12000,
        passengerDropOffs: [{ id: "legacy", name: "Legacy passenger", distanceMeters: 12000 }]
    });
    assert.equal(share(result, "legacy").distanceMeters, 12000);
    assert.equal(paise(result.sumRupees), paise(result.totalFareRupees));
});

test("unreliable or empty distances are rejected", () => {
    assert.throws(() => allocateFare({
        routeDistanceMeters: 0,
        passengerDropOffs: [{ id: "a", name: "A", distanceMeters: 1000 }]
    }));
    assert.throws(() => allocateFare({
        routeDistanceMeters: 20000,
        passengerDropOffs: [{ id: "a", name: "A", distanceMeters: 40000 }]
    }));
    assert.throws(() => allocateFare({
        routeDistanceMeters: 20000,
        passengerDropOffs: [{ id: "a", name: "A", distanceMeters: 0 }]
    }));
});
