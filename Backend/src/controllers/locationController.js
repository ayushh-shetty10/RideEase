const { geocodeLocation, suggestPlaces } = require("../services/geocodingService");

const errorStatus = (error) => {
    if (["LOCATION_NOT_FOUND", "LOCATION_AMBIGUOUS", "LOCATION_CONTEXT_REQUIRED"].includes(error.code)) return 422;
    if (error.code === "INVALID_COORDINATES") return 400;
    if (error.code === "EXTERNAL_QUEUE_FULL" || error.code === "GEOCODING_UNAVAILABLE") return 503;
    return 500;
};

const searchLocation = async (req, res) => {
    const query = typeof req.query.query === "string" ? req.query.query.trim() : "";
    if (query.length < 2 || query.length > 200) {
        return res.status(400).json({ message: "Search for a place using 2 to 200 characters." });
    }

    try {
        const result = await geocodeLocation(query);
        return res.json({ location: result });
    } catch (error) {
        console.error("Searching map locations failed:", error.code || error.message);
        return res.status(errorStatus(error)).json({
            message: error.message || "Location search could not be completed."
        });
    }
};

const suggestLocations = async (req, res) => {
    const query = typeof req.query.query === "string" ? req.query.query.trim() : "";
    if (query.length < 2 || query.length > 200) {
        return res.status(400).json({ message: "Search for a place using 2 to 200 characters." });
    }
    try {
        const suggestions = await suggestPlaces(query);
        return res.json({
            suggestions,
            attribution: "© OpenStreetMap contributors"
        });
    } catch (error) {
        console.error("Suggesting map places failed:", error.code || error.message);
        return res.status(errorStatus(error)).json({
            message: error.message || "Location search could not be completed."
        });
    }
};

module.exports = { searchLocation, suggestLocations };
