const test = require("node:test");
const assert = require("node:assert/strict");
const { validateRideFields } = require("./rideController");

const validRideInput = {
    source: "Pickup",
    destination: "Destination",
    departureAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    passengerCapacity: 2,
    genderPreference: "any_gender"
};

test("new rides require valid map-selected pickup and destination coordinates", () => {
    assert.equal(
        validateRideFields(validRideInput, {}, true).error,
        "Select both pickup and destination points on the map."
    );

    const result = validateRideFields({
        ...validRideInput,
        sourceCoordinates: [77.4963, 12.9085],
        destinationCoordinates: [77.5729, 12.9767]
    }, {}, true);

    assert.deepEqual(result.values.sourceCoordinates, [77.4963, 12.9085]);
    assert.deepEqual(result.values.destinationCoordinates, [77.5729, 12.9767]);
});

test("coordinate validation rejects out-of-range and malformed map points", () => {
    assert.match(validateRideFields({
        ...validRideInput,
        sourceCoordinates: [180.01, 12],
        destinationCoordinates: [77, 13]
    }, {}, true).error, /pickup point/);

    assert.match(validateRideFields({
        ...validRideInput,
        sourceCoordinates: [77, 12],
        destinationCoordinates: [77, 91]
    }, {}, true).error, /destination point/);
});
