// Run: node --test plugins/google-ads-scripts/tests/templates.test.mjs
// Each template runs whole, against stubs of the Google Ads services.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const assets = new URL('../skills/google-ads-scripts/assets/', import.meta.url);

const iterator = items => {
  let i = 0;
  return { hasNext: () => i < items.length, next: () => items[i++], totalNumEntities: () => items.length };
};

function selector(items) {
  const self = { withCondition: () => self, forDateRange: () => self, orderBy: () => self, get: () => iterator(items) };
  return self;
}

function run(template, { live, AdsApp }) {
  let source = readFileSync(new URL(template, assets), 'utf8');
  assert.match(source, /DRY_RUN: true,/, 'the template ships with the dry run on');
  if (live) source = source.replace('DRY_RUN: true,', 'DRY_RUN: false,');

  const rows = [];
  const emails = [];
  const sheet = { appendRow: row => rows.push(row), getRange: () => ({ setFontWeight() {} }) };
  const sandbox = vm.createContext({
    AdsApp,
    Logger: { log() {} },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => sheet }) },
    MailApp: { sendEmail: (to, subject, body) => emails.push(body) }
  });
  vm.runInContext(`${source}\nmain();`, sandbox);
  return { rows: rows.map(([, ...rest]) => rest), email: emails.join('\n') };
}

function runOptimizer({ live, campaigns }) {
  const calls = [];
  const entities = campaigns.map(c => ({
    getId: () => c.name,
    getName: () => c.name,
    pause: () => calls.push([c.name, 'pause']),
    getBudget: () => ({
      isExplicitlyShared: () => Boolean(c.shared),
      getAmount: () => 100,
      setAmount: amount => calls.push([c.name, amount])
    })
  }));
  const metrics = campaigns.map(c => ({
    campaign: { id: c.name },
    metrics: { costMicros: '100000000', conversions: 10, conversionsValue: c.roas * 100 }
  }));
  const AdsApp = { campaigns: () => selector(entities), search: () => iterator(metrics) };
  return { calls, ...run('campaign-optimizer-template.js', { live, AdsApp }) };
}

const campaigns = [
  { name: 'Winner', roas: 5 },
  { name: 'Shared', roas: 5, shared: true },
  { name: 'Middling', roas: 2.5 },
  { name: 'Loser', roas: 1.5 }
];

test('the optimiser reports the changes it makes, and lists shared budgets as skipped', () => {
  const { calls, rows, email } = runOptimizer({ live: true, campaigns });

  assert.deepEqual(calls, [['Winner', 110], ['Middling', 90], ['Loser', 'pause']]);
  assert.deepEqual(rows.map(([, action, name]) => [action, name]), [
    ['PAUSED', 'Loser'],
    ['BUDGET_INCREASED', 'Winner'],
    ['BUDGET_DECREASED', 'Middling'],
    ['SKIPPED', 'Shared']
  ]);
  assert.match(rows[1][3], /100 -> 110/);
  assert.match(email, /Budget Increased: 1\n/);
});

test('an optimiser dry run changes nothing and logs what a live run would do', () => {
  const dry = runOptimizer({ live: false, campaigns });
  const live = runOptimizer({ live: true, campaigns });

  assert.deepEqual(dry.calls, []);
  assert.deepEqual(dry.rows.map(row => row.slice(1)), live.rows.map(row => row.slice(1)));
});

function runBidManager({ live, bid, roas = 5, qualityScore = 7 }) {
  const calls = [];
  const keyword = {
    getId: () => 2,
    getText: () => 'running shoes',
    getAdGroup: () => ({ getId: () => 1 }),
    getCampaign: () => ({ getName: () => 'Brand' }),
    getQualityScore: () => qualityScore,
    pause: () => calls.push('pause'),
    bidding: () => ({ getCpc: () => bid, setCpc: newBid => calls.push(newBid) })
  };
  const row = {
    adGroup: { id: 1 },
    adGroupCriterion: { criterionId: 2 },
    metrics: { clicks: '100', costMicros: '100000000', conversions: 10, conversionsValue: roas * 100 }
  };
  const AdsApp = { keywords: () => selector([keyword]), search: () => iterator([row]) };
  return { calls, ...run('bid-manager-template.js', { live, AdsApp }) };
}

test('no bid moves more than 25% in one run, also from outside the bid limits', () => {
  assert.deepEqual(runBidManager({ live: true, bid: 40 }).calls, [30]);
  assert.deepEqual(runBidManager({ live: true, bid: 0.04 }).calls, [0.05]);
  assert.deepEqual(runBidManager({ live: true, bid: 1 }).calls, [1.1]);
  assert.deepEqual(runBidManager({ live: true, bid: 9.5 }).calls, [10]);
});

test('a keyword with a very low quality score is paused, and only in a live run', () => {
  assert.deepEqual(runBidManager({ live: true, bid: 1, qualityScore: 2 }).calls, ['pause']);

  const dry = runBidManager({ live: false, bid: 1, qualityScore: 2 });
  assert.deepEqual(dry.calls, []);
  assert.equal(dry.rows[0][1], 'PAUSED');
});
