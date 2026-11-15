import { pickCrewForRole } from './pick-crew-for-role';

const moonrise = [
    { id: 1, roles: ['director', 'producer', 'videographer', 'editor', 'sound_engineer'], busy: false },
    { id: 2, roles: ['director', 'videographer', 'sound_engineer'], busy: true },
    { id: 3, roles: ['editor', 'producer'], busy: false },
];

describe('pick crew for an open role', () => {
    it('uses Corri for the edit and Daniel for the other open roles', () => {
        const chosen: number[] = [];
        const editor = pickCrewForRole('editor', moonrise, chosen);
        chosen.push(editor!);
        const producer = pickCrewForRole('producer', moonrise, chosen);
        chosen.push(producer!);
        const sound = pickCrewForRole('sound_engineer', moonrise, chosen);
        const camera = pickCrewForRole('videographer', moonrise, chosen);

        expect(editor).toBe(3);
        expect(producer).toBe(1);
        expect(sound).toBe(1);
        expect(camera).toBe(1);
    });

    it('does not assign someone who is already booked that day', () => {
        expect(pickCrewForRole('videographer', moonrise, [])).toBe(1);
        expect(pickCrewForRole('videographer', [
            { id: 2, roles: ['videographer'], busy: true },
        ], [])).toBeNull();
    });
});
