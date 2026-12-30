import { formatTimeAgo } from '../src/utils/time-ago';

describe('A2-02：无效时间不抛错', () => {
  test.each([undefined, null, NaN, 'abc', Infinity, {}])('createdAt=%p 返回「—」', (v) => {
    expect(() => formatTimeAgo(v, 'zh', '刚刚')).not.toThrow();
    expect(formatTimeAgo(v, 'zh', '刚刚')).toBe('—');
    expect(formatTimeAgo(v, 'en', 'Just now')).toBe('—');
  });

});
