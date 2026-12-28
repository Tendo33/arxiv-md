import { translations } from '@config/locales';

describe('设计验收 M7：Key 区统一叫 Key', () => {
  test('token_* 与 MinerU 说明里不再出现 Token（中英）', () => {
    for (const l of ['zh', 'en']) {
      const tr = translations[l];
      const keys = Object.keys(tr).filter((k) => k.startsWith('token_')).concat('mode_requires_token');
      expect(keys.length).toBeGreaterThan(4);
      for (const k of keys) expect(`${l}.${k} → ${tr[k]}`.split(' → ')[1]).not.toMatch(/token/i);
    }
  });
});
