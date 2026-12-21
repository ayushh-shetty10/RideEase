const jwt = require("jsonwebtoken");

const requireAuth = (req, res, next) => {
    const authorization = req.get("authorization");
    const [scheme, token] = authorization ? authorization.split(" ") : [];

    if (scheme !== "Bearer" || !token) {
        return res.status(401).json({ message: "Authentication is required." });
    }

    try {
        const payload = jwt.verify(token, process.env.JWT_SECRET);
        if (typeof payload === "string" || typeof payload.sub !== "string") {
            return res.status(401).json({ message: "Invalid or expired token." });
        }

        req.studentId = payload.sub;
        return next();
    } catch (error) {
        return res.status(401).json({ message: "Invalid or expired token." });
    }
};

module.exports = requireAuth;
