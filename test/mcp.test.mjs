import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('MCP saves content plans and rejects unapproved operations', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'youtube-mcp-test-'));
  const serverPath = fileURLToPath(new URL('../src/server.mjs', import.meta.url));
  const client = new Client({ name: 'integration-test', version: '1.0.0' });
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: [serverPath],
      env: { XDG_DATA_HOME: dataDir },
    }));
    const { tools } = await client.listTools();
    assert.ok(tools.some(tool => tool.name === 'analytics_report'));
    assert.ok(tools.some(tool => tool.name === 'execute_approved'));

    const plan = { title: 'Sample video', format: 'short', plannedAt: '2026-12-15T20:00:00+03:00' };
    const saved = await client.callTool({ name: 'content_plan_save', arguments: plan });
    assert.ok(!saved.isError, saved.content[0].text);
    const item = JSON.parse(saved.content[0].text);
    assert.equal(item.planned_at, '2026-12-15T17:00:00.000Z');

    const updated = await client.callTool({
      name: 'content_plan_save',
      arguments: { ...plan, planId: item.id, status: 'ready' },
    });
    assert.ok(!updated.isError, updated.content[0].text);
    const listed = await client.callTool({ name: 'content_plan_list', arguments: {} });
    assert.deepEqual(JSON.parse(listed.content[0].text).map(({ id, status }) => [id, status]), [[item.id, 'ready']]);

    const denied = await client.callTool({
      name: 'execute_approved',
      arguments: { draftId: '39248457-a786-4cc7-9e6d-d0b4ebad8357' },
    });
    assert.equal(denied.isError, true);
    assert.match(denied.content[0].text, /Approve this draft/u);
  } finally {
    await client.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});
