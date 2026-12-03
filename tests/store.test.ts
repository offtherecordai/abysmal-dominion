import { describe, expect, it } from 'vitest';
import { newGame, PERMANENT } from '../src/core/state';
import { StoreService } from '../src/monetization/store';
import { MockPaymentProvider } from '../src/monetization/payments';
import { builderSlots, claimMonthlyCard, claimPassReward } from '../src/core/actions';
import { vipLevel } from '../src/monetization/vip';
import { recruit, starUp } from '../src/core/heroes';
import { LEGENDARY_PITY } from '../src/data/heroes';

const T0 = 1_700_000_000_000;

describe('store & monetization hooks', () => {
  it('second builder (permanent) unlocks a slot, grants VIP points, and is one-time', async () => {
    const s = newGame(T0);
    const shop = new StoreService();
    const events: string[] = [];
    shop.onEvent((e) => events.push(e.type));
    expect((await shop.purchase(s, 'builder2_perm')).ok).toBe(true);
    expect(s.secondBuilderUntil).toBe(PERMANENT);
    expect(builderSlots(s)).toBe(2);
    expect(s.vipPoints).toBe(1999);
    expect(vipLevel(s.vipPoints)).toBe(3);
    expect(await shop.purchase(s, 'builder2_perm')).toMatchObject({ ok: false, reason: 'limit_reached' });
    expect(events).toContain('purchase_success');
  });

  it('declined payments grant nothing', async () => {
    const s = newGame(T0);
    const shop = new StoreService(new MockPaymentProvider('decline'));
    const gems = s.gems;
    expect((await shop.purchase(s, 'gems_1200')).ok).toBe(false);
    expect(s.gems).toBe(gems);
    expect(s.purchases).toHaveLength(0);
  });

  it('gem-priced SKUs spend gems and enforce daily limits', async () => {
    const s = newGame(T0);
    s.gems = 10_000;
    const shop = new StoreService();
    for (let i = 0; i < 5; i++) expect((await shop.purchase(s, 'key_gems')).ok).toBe(true);
    expect((await shop.purchase(s, 'key_gems')).ok).toBe(false);
    s.now += 86_400_000;
    expect((await shop.purchase(s, 'key_gems')).ok).toBe(true);
  });

  it('monthly card pays out once per day', async () => {
    const s = newGame(T0);
    await new StoreService().purchase(s, 'monthly_card');
    const g = s.gems;
    expect(claimMonthlyCard(s).ok).toBe(true);
    expect(s.gems).toBe(g + 100);
    expect(claimMonthlyCard(s).ok).toBe(false);
    s.now += 86_400_000;
    expect(claimMonthlyCard(s).ok).toBe(true);
  });

  it('season pass premium track is locked until purchased; elite adds levels', async () => {
    const s = newGame(T0);
    s.seasonPass.xp = 100;
    expect(claimPassReward(s, 1, 'free').ok).toBe(true);
    expect(claimPassReward(s, 1, 'premium').ok).toBe(false);
    await new StoreService().purchase(s, 'season_pass_elite');
    expect(s.seasonPass.xp).toBe(1100);
    expect(claimPassReward(s, 1, 'premium').ok).toBe(true);
    expect(claimPassReward(s, 10, 'premium').ok).toBe(true);
  });

  it('hero recruitment honours legendary pity and shards ascend heroes', () => {
    const s = newGame(T0);
    s.abyssKeys = LEGENDARY_PITY;
    const rarities = Array.from({ length: LEGENDARY_PITY }, () => recruit(s)!.hero.rarity);
    expect(rarities).toContain('legendary');
    s.heroes.brack.shards = 10;
    expect(starUp(s, 'brack')).toBe(true);
    expect(s.heroes.brack.stars).toBeGreaterThanOrEqual(2);
  });
});
