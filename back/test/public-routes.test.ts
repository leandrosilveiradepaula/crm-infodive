import { describe, expect, it } from 'vitest';
import { isPublicRoute } from '../src/contracts/public-routes';

describe('public route policy', () => {
  it('allows Microsoft login and intentional public routes', () => {
    expect(isPublicRoute('/login')).toBe(true);
    expect(isPublicRoute('/api/auth/sign-in/social')).toBe(true);
    expect(isPublicRoute('/api/auth/callback/microsoft')).toBe(true);
    expect(isPublicRoute('/api/auth/error')).toBe(true);
    expect(isPublicRoute('/api/auth/logout')).toBe(true);
    expect(isPublicRoute('/proposals/public/abcdef1234567890')).toBe(true);
    expect(isPublicRoute('/portal/abcdef1234567890abcdef1234567890')).toBe(true);
    expect(isPublicRoute('/api/proposals/public/abcdef1234567890')).toBe(true);
    expect(isPublicRoute(`/proposals/public/${'Ab_-'.repeat(10)}xyz`)).toBe(true);
    expect(isPublicRoute(`/api/proposals/public/${'Ab_-'.repeat(10)}xyz`)).toBe(true);
    expect(isPublicRoute(`/api/proposals/public/${'a'.repeat(44)}x`)).toBe(false);
  });

  it('keeps authenticated and removed password routes out of public paths', () => {
    expect(isPublicRoute('/dashboard')).toBe(false);
    expect(isPublicRoute('/api/auth/me')).toBe(false);
    expect(isPublicRoute('/api/auth/login')).toBe(false);
    expect(isPublicRoute('/auth/callback')).toBe(false);
    expect(isPublicRoute('/api/auth/signup')).toBe(false);
    expect(isPublicRoute('/api/customers/import')).toBe(false);
  });
});
