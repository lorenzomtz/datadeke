import { describe, expect, it } from 'vitest';
import { createProviderRegistry, type XgProvider } from './modelRegistry';
import { createProviderFixture, PROVIDER_FIXTURE_KINDS } from './providerFixtures';

describe('provider test fixtures', () => {
  it('covers full, partial, aggregate-only, and unconfigured providers', () => {
    expect(PROVIDER_FIXTURE_KINDS).toEqual([
      'full',
      'partial',
      'aggregate-only',
      'unconfigured',
    ]);
    const full = createProviderFixture('full');
    const partial = createProviderFixture('partial');
    const aggregate = createProviderFixture('aggregate-only');
    const unconfigured = createProviderFixture('unconfigured');

    expect(full.capabilities).toEqual({
      shotLevel: true,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: true,
    });
    expect(partial.capabilities).toMatchObject({
      shotLevel: true,
      team: true,
      skater: false,
      goalie: false,
      gameLog: false,
      situation: false,
      periodSplits: false,
    });
    expect(aggregate.capabilities).toEqual({
      shotLevel: false,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: false,
    });
    expect(unconfigured.accessTier).toBe('key-required');
    expect(unconfigured.credentials?.envVar).toBe('ONICE_API_KEY');
  });

  it('returns normalized provider snapshots that match each fixture capability set', async () => {
    const full = await createProviderFixture('full').sync({ providerId: 'moneypuck' });
    const partial = await createProviderFixture('partial').sync({
      providerId: 'pucknightly',
    });
    const aggregate = await createProviderFixture('aggregate-only').sync({
      providerId: 'naturalstattrick',
    });
    const unconfigured = await createProviderFixture('unconfigured').sync({
      providerId: 'onice',
    });

    for (const result of [full, partial, aggregate]) {
      expect('status' in result).toBe(false);
    }
    if ('status' in full || 'status' in partial || 'status' in aggregate) {
      throw new Error('Expected snapshots from configured fixtures.');
    }
    expect(full.shots?.length).toBeGreaterThan(0);
    expect(partial.shots?.length).toBeGreaterThan(0);
    expect(partial.skaters ?? []).toHaveLength(0);
    expect(partial.goalies ?? []).toHaveLength(0);
    expect(aggregate.shots ?? []).toHaveLength(0);
    expect(aggregate.teams?.length).toBeGreaterThan(0);
    expect(unconfigured).toMatchObject({
      status: 'unavailable',
      reason: expect.stringMatching(/ONICE_API_KEY/),
    });
  });

  it('omits records for capabilities marked false', async () => {
    const partial = createProviderFixture('partial');
    partial.capabilities.team = false;
    const snapshot = await partial.sync({ providerId: 'pucknightly' });

    expect('status' in snapshot).toBe(false);
    if ('status' in snapshot) {
      throw new Error('Expected a snapshot from the partial fixture.');
    }
    expect(snapshot.teams).toEqual([]);
    expect(snapshot.shots?.length).toBeGreaterThan(0);
  });

  it('can drive registry status for every fixture shape', () => {
    const providers: XgProvider[] = [
      createProviderFixture('full'),
      createProviderFixture('aggregate-only'),
      createProviderFixture('unconfigured'),
      createProviderFixture('partial'),
    ];
    const registry = createProviderRegistry(providers, {
      enabledProviders: ['moneypuck', 'pucknightly', 'naturalstattrick', 'onice'],
      configuredProviders: ['naturalstattrick'],
      defaultModel: 'moneypuck',
    });

    expect(registry.statuses.map(({ id, status }) => ({ id, status }))).toEqual([
      { id: 'moneypuck', status: 'enabled' },
      { id: 'naturalstattrick', status: 'configured' },
      { id: 'onice', status: 'unconfigured' },
      { id: 'pucknightly', status: 'enabled' },
    ]);
  });
});
