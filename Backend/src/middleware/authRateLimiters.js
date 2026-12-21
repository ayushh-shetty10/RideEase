const { rateLimit } = require("express-rate-limit");

const rateLimitResponse = (req, res) => res.status(429).json({
    message: "Too many requests. Please wait a while and try again."
});

const registrationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: rateLimitResponse
});

const credentialResendLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 3,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: rateLimitResponse
});

module.exports = { registrationLimiter, credentialResendLimiter };
