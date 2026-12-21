const test = require("node:test");
const assert = require("node:assert/strict");
const { isCancelledRideVisible, cancelledVisibleUntil } = require("./cancelledRideVisibility");

const now = new Date("2026-12-19T10:00:00.000Z");

test("a cancelled ride stays visible for 10 minutes", () => {
    const ride = { status: "Cancelled", cancelledAt: new Date(now.getTime() - 9 * 60 * 1000) };
    assert.equal(isCancelledRideVisible(ride, now), true);
    assert.equal(cancelledVisibleUntil(ride), new Date(ride.cancelledAt.getTime() + 10 * 60 * 1000).toISOString());
});

test("a cancelled ride is hidden once 10 minutes have passed", () => {
    const ride = { status: "Cancelled", cancelledAt: new Date(now.getTime() - 10 * 60 * 1000) };
    assert.equal(isCancelledRideVisible(ride, now), false);
});

test("older cancelled rides without a timestamp use updatedAt and hide when that is old", () => {
    assert.equal(isCancelledRideVisible({
        status: "Cancelled",
        updatedAt: new Date(now.getTime() - 11 * 60 * 1000)
    }, now), false);
    assert.equal(isCancelledRideVisible({
        status: "Cancelled",
        updatedAt: new Date(now.getTime() - 2 * 60 * 1000)
    }, now), true);
    assert.equal(isCancelledRideVisible({ status: "Cancelled" }, now), false);
});

test("open rides are not affected by the cancellation window", () => {
    assert.equal(isCancelledRideVisible({ status: "Open" }, now), true);
});
