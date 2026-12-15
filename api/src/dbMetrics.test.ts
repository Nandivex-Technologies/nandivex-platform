import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpuBetween, readMetrics } from './dbMetricsRules';

const text = (idle: number, user: number) => `# HELP node_cpu_seconds_total seconds
node_cpu_seconds_total{cpu="0",mode="idle"} ${idle}
node_cpu_seconds_total{cpu="0",mode="user"} ${user}
node_memory_MemTotal_bytes 1000
node_memory_MemAvailable_bytes{project="x"} 390
node_filesystem_size_bytes{mountpoint="/"} 100
node_filesystem_avail_bytes{mountpoint="/"} 10
node_filesystem_size_bytes{mountpoint="/data"} 2e3
node_filesystem_avail_bytes{mountpoint="/data"} 1.7e3
pg_stat_database_num_backends{datname="postgres"} 14
pg_stat_database_num_backends{datname="template1"} 0`;

test('reads memory, the data disk and connections', () => {
  const r = readMetrics(text(90, 10));
  assert.equal(Math.round(r.ram!), 61);
  assert.equal(Math.round(r.disk!), 15);
  assert.equal(r.connections, 14);
});

test('works out the processor from two readings', () => {
  assert.equal(Math.round(cpuBetween(readMetrics(text(90, 10)), readMetrics(text(188, 12)))!), 2);
  assert.equal(cpuBetween(readMetrics(text(90, 10)), readMetrics(text(90, 10))), null);
});

test('says nothing for what is missing', () => {
  const r = readMetrics('');
  assert.deepEqual([r.ram, r.disk, r.connections], [null, null, null]);
});
