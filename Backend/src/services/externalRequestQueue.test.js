const test = require("node:test");
const assert = require("node:assert/strict");
const ExternalRequestQueue = require("./externalRequestQueue");

test("queue deduplicates identical work and separates requests by at least one second", async () => {
    const queue = new ExternalRequestQueue();
    const requestStarts = [];
    const first = queue.enqueue("same", async () => {
        requestStarts.push(Date.now());
        return "complete";
    });
    const duplicate = queue.enqueue("same", async () => {
        assert.fail("duplicate work should not execute");
    });
    const second = queue.enqueue("other", async () => {
        requestStarts.push(Date.now());
        return "complete";
    });

    assert.strictEqual(first, duplicate);
    await Promise.all([first, second]);
    assert.equal(requestStarts.length, 2);
    assert.ok(requestStarts[1] - requestStarts[0] >= 1000);
});
