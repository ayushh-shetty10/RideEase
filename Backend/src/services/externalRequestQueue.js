const MIN_REQUEST_INTERVAL_MS = 1000;
const MAX_PENDING_REQUESTS = 10;

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

class ExternalRequestQueue {
    constructor() {
        this.pending = [];
        this.inFlight = new Map();
        this.lastCompletedAt = Date.now();
        this.running = false;
    }

    enqueue(key, task) {
        const existing = this.inFlight.get(key);
        if (existing) return existing;
        if (this.pending.length >= MAX_PENDING_REQUESTS) {
            const error = new Error("The location service is busy. Please try again in a moment.");
            error.code = "EXTERNAL_QUEUE_FULL";
            return Promise.reject(error);
        }

        const promise = new Promise((resolve, reject) => {
            this.pending.push({ key, task, resolve, reject });
        });
        this.inFlight.set(key, promise);
        if (!this.running) void this.processQueue();
        return promise;
    }

    async processQueue() {
        this.running = true;
        while (this.pending.length) {
            const request = this.pending.shift();
            const delay = Math.max(
                0,
                MIN_REQUEST_INTERVAL_MS - (Date.now() - this.lastCompletedAt)
            );
            if (delay) await wait(delay);
            try {
                request.resolve(await request.task());
            } catch (error) {
                request.reject(error);
            } finally {
                this.lastCompletedAt = Date.now();
                this.inFlight.delete(request.key);
            }
        }
        this.running = false;
    }
}

module.exports = ExternalRequestQueue;
