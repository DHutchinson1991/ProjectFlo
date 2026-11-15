export type CrewCandidate = {
    id: number;
    roles: string[];
    /** Already booked on another job that day. */
    busy: boolean;
};

/**
 * Pick a free person who holds the role.
 * Prefer someone not already chosen for another open role.
 * Reuse a free person only when nobody else can do the role.
 * A busy person is never chosen.
 */
export function pickCrewForRole(
    role: string,
    candidates: CrewCandidate[],
    alreadyChosen: number[] = [],
): number | null {
    const free = candidates
        .filter((person) => !person.busy && person.roles.includes(role))
        .sort((left, right) => left.roles.length - right.roles.length || left.id - right.id);
    const unused = free.find((person) => !alreadyChosen.includes(person.id));
    return (unused ?? free[0])?.id ?? null;
}
