import { isStoredMrAndMrsTitle, resolveHeroTitle } from './proposal-hero';

describe('proposal hero title', () => {
    it('uses the seeded wedding template and the couple label', () => {
        const title = resolveHeroTitle(
            'Wedding',
            'Mary',
            'Jackson',
            'Mary Jackson & Grace Hopper',
            "{client_name}'s Wedding",
        );
        expect(title).toBe("Mary Jackson & Grace Hopper's Wedding");
    });

    it('uses the contact name when the template has no partner', () => {
        const title = resolveHeroTitle('wedding', 'Mary', 'Jackson', 'Mary Jackson', "{client_name}'s Wedding");
        expect(title).toBe("Mary Jackson's Wedding");
    });

    it('leaves birthday titles on their own line', () => {
        expect(resolveHeroTitle('Birthday', 'Ada', 'Lovelace', 'Ada Lovelace', "{client_name}'s Wedding"))
            .toBe("Ada's Birthday Celebration");
    });

    it('recognises only the stored Mr & Mrs last-name hero', () => {
        expect(isStoredMrAndMrsTitle('Mr & Mrs Jackson', 'Jackson')).toBe(true);
        expect(isStoredMrAndMrsTitle("Mary Jackson's Wedding", 'Jackson')).toBe(false);
        expect(isStoredMrAndMrsTitle('Mr & Mrs Jackson', 'Hopper')).toBe(false);
    });
});
