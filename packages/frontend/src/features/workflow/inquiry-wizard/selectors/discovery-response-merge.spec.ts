import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mergeDiscoveryResponses } from './discovery-response-merge';

describe('mergeDiscoveryResponses', () => {
    it('keeps a saved connection answer when the form has not loaded that key', () => {
        const saved = mergeDiscoveryResponses(
            {
                couple_story: 'They met at a friend’s birthday in Bristol.',
                venue_story: 'The grounds felt quiet.',
            },
            { venue_story: 'The grounds felt quiet.' },
        );
        assert.equal(saved.couple_story, 'They met at a friend’s birthday in Bristol.');
        assert.equal(saved.venue_story, 'The grounds felt quiet.');
    });

    it('lets a later edit replace the saved answer, including clearing it', () => {
        const saved = mergeDiscoveryResponses(
            { couple_story: 'Old story', most_excited: 'The vows' },
            { couple_story: '', most_excited: 'The first dance with the live band.' },
        );
        assert.equal(saved.couple_story, '');
        assert.equal(saved.most_excited, 'The first dance with the live band.');
    });

    it('keeps a long answer and an empty phase beside a multi-select', () => {
        const long = 'A'.repeat(2000);
        const saved = mergeDiscoveryResponses(
            { final_questions: 'No further questions.' },
            {
                couple_story: long,
                camera_comfort: '',
                style_preferences: ['Documentary', 'Natural'],
            },
        );
        assert.equal(saved.couple_story, long);
        assert.equal(saved.camera_comfort, '');
        assert.deepEqual(saved.style_preferences, ['Documentary', 'Natural']);
        assert.equal(saved.final_questions, 'No further questions.');
    });
});
