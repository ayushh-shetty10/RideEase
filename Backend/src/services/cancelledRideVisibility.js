const cancelledVisibleWindowMs = () => {
    const configured = Number(process.env.RIDE_CANCELLED_VISIBLE_MINUTES);
    const minutes = Number.isFinite(configured) && configured >= 0 ? configured : 10;
    return minutes * 60 * 1000;
};

const cancellationStamp = (ride) => ride?.cancelledAt || ride?.updatedAt || null;

const isCancelledRideVisible = (ride, now = new Date()) => {
    if (!ride || ride.status !== "Cancelled") return true;
    const stamp = cancellationStamp(ride);
    const time = stamp ? new Date(stamp).getTime() : NaN;
    if (!Number.isFinite(time)) return false;
    return now.getTime() - time < cancelledVisibleWindowMs();
};

const cancelledVisibleUntil = (ride) => {
    if (!ride || ride.status !== "Cancelled") return null;
    const stamp = cancellationStamp(ride);
    const time = stamp ? new Date(stamp).getTime() : NaN;
    if (!Number.isFinite(time)) return null;
    return new Date(time + cancelledVisibleWindowMs()).toISOString();
};

const visibleRideFilter = (extra = {}) => {
    const cutoff = new Date(Date.now() - cancelledVisibleWindowMs());
    return {
        ...extra,
        $or: [
            { status: { $ne: "Cancelled" } },
            { status: "Cancelled", cancelledAt: { $gt: cutoff } },
            {
                status: "Cancelled",
                updatedAt: { $gt: cutoff },
                $or: [
                    { cancelledAt: { $exists: false } },
                    { cancelledAt: null }
                ]
            }
        ]
    };
};

module.exports = {
    cancelledVisibleUntil,
    cancelledVisibleWindowMs,
    isCancelledRideVisible,
    visibleRideFilter
};
