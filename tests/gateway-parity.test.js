import fs from 'node:fs';
import path from 'node:path';
import { exportArxivPaper } from '../src/core/paper-export';

// 基准是 to-md-mcp 离线读取的产出；没有检出那个仓库时跳过（完整论文的对照见 to-md-mcp 的 npm run check:papers）
const GATEWAY = path.resolve(__dirname, '../../to-md-mcp/tests/fixtures/papers');
const suite = fs.existsSync(GATEWAY) ? describe : describe.skip;

suite('与 to-md-mcp 离线产出一致', () => {
  test.each(['2305.18290', '2402.18762', '2402.19469'])('%s', async (id) => {
    const paper = await exportArxivPaper({
      arxivId: id,
      fetchImpl: async (url) => {
        const body = url.includes('id_list=')
          ? `<feed><entry><id>http://arxiv.org/abs/${id}</id><published>2024-02-28T00:00:00Z</published><title>API title</title><summary>API abstract.</summary><author><name>Ada Lovelace</name></author><author><name>Łukasz K&#225;iser</name></author></entry></feed>`
          : fs.readFileSync(path.join(__dirname, `fixtures/papers/${id}.html`), 'utf8');
        return { ok: true, status: 200, url, headers: new Headers({ 'content-type': 'text/html' }), text: async () => body };
      },
    });
    expect(paper.content).toBe(fs.readFileSync(path.join(GATEWAY, `${id}.md`), 'utf8'));
  });
});
