import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computePublicScreens } from './wizard-navigation';
import type { EventTypeConfig } from '../types';

const weddingConfig = {
    showPartner: true,
    showGuests: true,
} as EventTypeConfig;

describe('computePublicScreens welcome', () => {
    it('starts on welcome before occasion', () => {
        const screens = computePublicScreens({}, weddingConfig);
        assert.deepEqual(screens, ['welcome', 'event_type']);
    });

    it('keeps welcome at the front after occasion is chosen', () => {
        const screens = computePublicScreens({ event_type: 'wedding' }, weddingConfig);
        assert.equal(screens[0], 'welcome');
        assert.equal(screens[1], 'event_type');
        assert.ok(screens.includes('date'));
    });
});
