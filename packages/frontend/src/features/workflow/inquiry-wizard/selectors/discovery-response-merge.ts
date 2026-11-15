/**
 * A discovery save replaces the stored answers.
 * Keys the form has not loaded yet stay as they were saved.
 * A key present on the form, including an empty string, is the new value.
 */
export function mergeDiscoveryResponses(
    saved: Record<string, unknown> | null | undefined,
    form: Record<string, string | string[]>,
): Record<string, string | string[]> {
    const next: Record<string, string | string[]> = {};
    if (saved) {
        for (const [key, value] of Object.entries(saved)) {
            if (typeof value === 'string') next[key] = value;
            else if (Array.isArray(value) && value.every((item) => typeof item === 'string')) next[key] = value;
        }
    }
    return { ...next, ...form };
}
