/**
 * HK STORE - IN-MEMORY SLIDING-WINDOW RATE LIMITER
 */
const rateBuckets = new Map();

function checkRateLimit(key, maxAttempts = 10, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const list = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (list.length >= maxAttempts) {
    rateBuckets.set(key, list);
    return false;
  }
  list.push(now);
  rateBuckets.set(key, list);
  return true;
}

function clearRateLimit(key) {
  rateBuckets.delete(key);
}

function resetAllRateLimits() {
  rateBuckets.clear();
}

module.exports = {
  checkRateLimit,
  clearRateLimit,
  resetAllRateLimits
};
