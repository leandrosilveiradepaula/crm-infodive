import { describe, expect, it } from 'vitest';
import { opportunityPlacementFailure } from '../../test/e2e/opportunity-placement.mjs';

const desktop = { left: 480, right: 1440, top: 0, bottom: 960, width: 1440, height: 960, translate: 'none' };
const mobile = { left: 12, right: 378, top: 22, bottom: 822, width: 390, height: 844, translate: 'none' };

describe('measured opportunity inspector placement', () => {
    it('accepts a full-height right dock on standard and short desktops', () => {
        expect(opportunityPlacementFailure(desktop)).toBeNull();
        expect(opportunityPlacementFailure({ ...desktop, bottom: 420, height: 420 })).toBeNull();
        expect(opportunityPlacementFailure({ ...desktop, left: 64, right: 1024, width: 1024 })).toBeNull();
    });
    it('accepts a centered mobile or tablet panel', () => {
        expect(opportunityPlacementFailure(mobile)).toBeNull();
        expect(opportunityPlacementFailure({ ...mobile, left: 20, right: 748, width: 768, top: 40, bottom: 984, height: 1024 })).toBeNull();
    });
    it('rejects every clipped edge and inherited translation', () => {
        for (const patch of [{ left: -2 }, { top: -2 }, { right: 1442 }, { bottom: 962 }, { translate: '-50% -50%' }]) {
            expect(opportunityPlacementFailure({ ...desktop, ...patch })).toBe('CRM_DEAL_INSPECTOR_OUTSIDE_VIEWPORT');
        }
    });
    it('rejects an inside-viewport desktop that is not full-height and right-docked', () => {
        for (const patch of [{ right: 1436 }, { top: 4 }, { bottom: 956 }]) {
            expect(opportunityPlacementFailure({ ...desktop, ...patch })).toBe('CRM_DEAL_INSPECTOR_NOT_DOCKED');
        }
    });
    it('rejects horizontal or vertical mobile displacement even when all edges fit', () => {
        expect(opportunityPlacementFailure({ ...mobile, left: 2 })).toBe('CRM_DEAL_INSPECTOR_NOT_CENTERED');
        expect(opportunityPlacementFailure({ ...mobile, top: 2 })).toBe('CRM_DEAL_INSPECTOR_NOT_CENTERED');
    });
    it('rejects nonfinite and collapsed geometry instead of silently passing it', () => {
        for (const patch of [{ left: NaN }, { width: Infinity }, { height: 0 }, { right: 480 }, { bottom: 0 }]) {
            expect(opportunityPlacementFailure({ ...desktop, ...patch })).toBe('CRM_DEAL_INSPECTOR_INVALID_GEOMETRY');
        }
    });
});
