import { describe, it, expect } from 'vitest';
import { reorderVisibleDashboardWidgets as reorder } from '../src/lib/dashboard-layout';

describe('Dashboard visible-only reorder', () => {
  const widgets = [
    { id: 'hidden-first', isVisible: false },
    { id: 'stats', isVisible: true },
    { id: 'hidden-middle', isVisible: false },
    { id: 'tasks', isVisible: true },
    { id: 'health', isVisible: true },
  ];
  it('moves visible items while retaining hidden configuration slots', () => {
    expect(reorder(widgets, 0, 2, 'stats').map(item => item.id))
      .toEqual(['hidden-first','tasks','hidden-middle','health','stats']);
    expect(reorder(widgets, 2, 0, 'health').map(item => item.id))
      .toEqual(['hidden-first','health','hidden-middle','stats','tasks']);
    expect(widgets[1].id).toBe('stats');
  });
  it('rejects stale or invalid drag events', () => {
    expect(reorder(widgets, 0, 2, 'tasks')).toBe(widgets);
    expect(reorder(widgets, 0, 3, 'stats')).toBe(widgets);
    expect(reorder(widgets, -1, 0, 'stats')).toBe(widgets);
    expect(reorder(widgets, 1, 1, 'tasks')).toBe(widgets);
  });
});
