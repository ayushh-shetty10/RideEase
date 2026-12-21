const FARE_RATES = Object.freeze({
    economy_cab: Object.freeze({
        baseFareRupees: Number(process.env.CAB_ECONOMY_BASE_FARE) || 100,
        baseDistanceKm: Number(process.env.CAB_ECONOMY_BASE_KM) || 4,
        perKmRupees: Number(process.env.CAB_ECONOMY_PER_KM) || 24
    }),
    next_cab: Object.freeze({
        baseFareRupees: Number(process.env.CAB_NEXT_BASE_FARE) || 115,
        baseDistanceKm: Number(process.env.CAB_NEXT_BASE_KM) || 4,
        perKmRupees: Number(process.env.CAB_NEXT_PER_KM) || 28
    }),
    auto: Object.freeze({
        baseFareRupees: Number(process.env.CAB_AUTO_BASE_FARE) || 36,
        baseDistanceKm: Number(process.env.CAB_AUTO_BASE_KM) || 2,
        perKmRupees: Number(process.env.CAB_AUTO_PER_KM) || 18
    })
});

const fareAtDistance = (distanceMeters, category) => {
    const rates = FARE_RATES[category] || FARE_RATES.economy_cab;
    const distanceKm = Math.max(0, distanceMeters / 1000);
    if (distanceKm <= rates.baseDistanceKm) {
        return distanceKm <= 0 ? 0 : rates.baseFareRupees * (distanceKm / rates.baseDistanceKm);
    }
    return rates.baseFareRupees + (distanceKm - rates.baseDistanceKm) * rates.perKmRupees;
};

const allocateFare = ({ totalFareRupees, routeDistanceMeters, passengerDropOffs, category = "economy_cab" }) => {
    const routeDistance = Number(routeDistanceMeters);
    if (!Number.isFinite(routeDistance) || routeDistance <= 0) {
        throw new Error("A valid road-route distance is required to calculate fare.");
    }
    const slackMeters = Math.max(50, routeDistance * 0.02);
    const participants = [
        { id: "creator", name: "Ride creator", distanceMeters: routeDistance },
        ...(Array.isArray(passengerDropOffs) ? passengerDropOffs : []).map((passenger) => ({ ...passenger }))
    ];
    for (const participant of participants) {
        const distance = Number(participant.distanceMeters);
        if (!Number.isFinite(distance) || distance <= 0 || distance > routeDistance + slackMeters) {
            throw new Error("A passenger drop-off could not be mapped reliably to the route.");
        }
        participant.distanceMeters = Math.min(routeDistance, distance);
    }
    const boundaries = [...new Set([
        0,
        ...participants.map((participant) => participant.distanceMeters),
        routeDistance
    ])].sort((a, b) => a - b).filter((value, index, values) => index === 0 || value > values[index - 1]);

    const precise = Object.fromEntries(participants.map((participant) => [participant.id, 0]));
    const estimatedSegmentCost = [];
    for (let index = 1; index < boundaries.length; index += 1) {
        const start = boundaries[index - 1];
        const end = boundaries[index];
        const occupants = participants.filter((participant) =>
            Number(participant.distanceMeters) >= end - 0.001
        );
        if (!occupants.length) continue;
        const segmentFare = fareAtDistance(end, category) - fareAtDistance(start, category);
        estimatedSegmentCost.push(segmentFare);
        for (const occupant of occupants) {
            precise[occupant.id] += segmentFare / occupants.length;
        }
    }
    const estimatedTotal = precise
        ? participants.reduce((sum, participant) => sum + precise[participant.id], 0)
        : 0;
    const total = Number.isFinite(Number(totalFareRupees))
        ? Number(totalFareRupees)
        : estimatedTotal;
    if (!Number.isFinite(total) || total < 0) throw new Error("The fare total must be valid.");
    const scale = estimatedTotal > 0 ? total / estimatedTotal : 0;
    const rupees = {};
    let allocated = 0;
    const ids = participants.map((participant) => participant.id);
    ids.filter((id) => id !== "creator").forEach((id) => {
        const share = Math.round(precise[id] * scale * 100);
        rupees[id] = share;
        allocated += share;
    });
    let remainder = Math.round(total * 100) - allocated;
    if (remainder < 0) {
        const donors = ids.filter((id) => id !== "creator").sort((left, right) => rupees[right] - rupees[left]);
        let overflow = -remainder;
        for (const id of donors) {
            const take = Math.min(rupees[id], overflow);
            rupees[id] -= take;
            overflow -= take;
            if (overflow === 0) break;
        }
    }
    const passengerPaise = ids.filter((id) => id !== "creator").reduce((sum, id) => sum + rupees[id], 0);
    rupees.creator = Math.round(total * 100) - passengerPaise;
    const breakdown = participants.map((participant) => ({
        id: participant.id,
        name: participant.name,
        distanceMeters: Math.min(routeDistance, Number(participant.distanceMeters)),
        shareRupees: rupees[participant.id] / 100
    }));
    return {
        totalFareRupees: total,
        breakdown,
        sumRupees: breakdown.reduce((sum, item) => sum + item.shareRupees, 0)
    };
};

const estimateFare = (options) => {
    const result = allocateFare({ ...options, totalFareRupees: null });
    return result;
};

module.exports = { FARE_RATES, fareAtDistance, allocateFare, estimateFare };
