const hits = new Map<string, number[]>();

/** Drop excess public submits from one address. The response must not mention customers. */
export function publicSubmitAllowed(key: string, now = Date.now(), limit = 8, windowMs = 15 * 60 * 1000): boolean {
    const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
    if (recent.length >= limit) {
        hits.set(key, recent);
        return false;
    }
    recent.push(now);
    hits.set(key, recent);
    return true;
}
