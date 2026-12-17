// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeRetentionBucket,
  consumeIsFirstWorkout,
  setsCountBucket,
  setAnalyticsOptOut,
  trackAppOpen,
  trackEvent,
} from '../src/lib/analytics';

describe('analytics helper (cookieless Umami)', () => {
  const originalLocation = window.location;
  const trackSpy = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    trackSpy.mockReset();
    window.umami = { track: trackSpy };
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { hostname: 'rackmark.web.app' },
    });
  });

  afterEach(() => {
    delete window.umami;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  it('computes retention buckets accurately', () => {
    expect(computeRetentionBucket('2026-12-01', '2026-12-01')).toBe('d0');
    expect(computeRetentionBucket('2026-12-01', '2026-12-02')).toBe('d1_3');
    expect(computeRetentionBucket('2026-12-01', '2026-12-04')).toBe('d1_3');
    expect(computeRetentionBucket('2026-12-01', '2026-12-08')).toBe('d4_7');
    expect(computeRetentionBucket('2026-12-01', '2026-12-20')).toBe('d8_30');
    expect(computeRetentionBucket('2026-11-01', '2026-12-10')).toBe('d30_plus');
  });

  it('sends events with platform and respects opt-out', () => {
    trackEvent('workout_completed', { mode: 'live', is_first: true });
    expect(trackSpy).toHaveBeenCalledTimes(1);
    expect(trackSpy).toHaveBeenCalledWith(
      'workout_completed',
      expect.objectContaining({
        mode: 'live',
        is_first: true,
        platform: expect.any(String),
      }),
    );

    setAnalyticsOptOut(true);
    trackEvent('ai_report_generated', { tone: 'simple' });
    expect(trackSpy).toHaveBeenCalledTimes(1);
  });

  it('tracks app_open once per day and demo_start on demo launches', () => {
    trackAppOpen({ demo: false, loggedIn: false });
    trackAppOpen({ demo: false, loggedIn: true });
    expect(trackSpy).toHaveBeenCalledTimes(1);
    expect(trackSpy).toHaveBeenCalledWith(
      'app_open',
      expect.objectContaining({
        retention: 'd0',
        logged_in: false,
        demo: false,
      }),
    );

    trackAppOpen({ demo: true, loggedIn: false });
    expect(trackSpy).toHaveBeenCalledTimes(2);
    expect(trackSpy).toHaveBeenLastCalledWith(
      'demo_start',
      expect.objectContaining({ demo: true }),
    );
  });

  it('tracks first workout flag and abandoned sets buckets', () => {
    expect(consumeIsFirstWorkout()).toBe(true);
    expect(consumeIsFirstWorkout()).toBe(false);
    expect(setsCountBucket(0)).toBe('0');
    expect(setsCountBucket(2)).toBe('1_3');
    expect(setsCountBucket(6)).toBe('4_plus');
  });
});
