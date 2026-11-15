/** Agreed next steps on the discovery questionnaire, mapped to tasks that already exist. */
export const DISCOVERY_NEXT_STEP_TASKS: Record<string, string> = {
    'Send proposal': 'Send Proposal',
    'Send contract': 'Prepare Contract',
    'Follow-up call': 'Discovery Call',
};

export interface DiscoveryNextAction {
    steps: string[];
    /** Existing inquiry task names to date. Never a reason to create a task. */
    taskNames: string[];
    followUpDate: string | null;
    summary: string | null;
}

function asText(value: unknown): string {
    if (typeof value !== 'string') return '';
    return value.trim();
}

export function parseDiscoverySignalList(value: unknown): string[] {
    if (Array.isArray(value)) {
        return value.map((item) => asText(item)).filter(Boolean);
    }
    const text = asText(value);
    if (!text) return [];
    if (text.startsWith('[')) {
        try {
            const parsed = JSON.parse(text) as unknown;
            if (Array.isArray(parsed)) return parsed.map((item) => asText(item)).filter(Boolean);
        } catch {
            return [text];
        }
    }
    return [text];
}

export function readDiscoveryNextAction(sentiment: unknown): DiscoveryNextAction {
    const record = sentiment && typeof sentiment === 'object' ? sentiment as Record<string, unknown> : {};
    const steps = parseDiscoverySignalList(record.agreed_next_steps);
    const followUpDate = /^\d{4}-\d{2}-\d{2}$/.test(asText(record.follow_up_date))
        ? asText(record.follow_up_date)
        : null;
    const taskNames = [...new Set(steps
        .map((step) => DISCOVERY_NEXT_STEP_TASKS[step])
        .filter((name): name is string => Boolean(name)))];
    const summary = steps.length === 0
        ? null
        : followUpDate
            ? `${steps.join(', ')} · follow up ${followUpDate}`
            : steps.join(', ');
    return { steps, taskNames, followUpDate, summary };
}

/** A saved questionnaire is complete only when the studio says so. */
export function isDiscoveryQuestionnaireComplete(status: string | null | undefined): boolean {
    return status === 'completed';
}
