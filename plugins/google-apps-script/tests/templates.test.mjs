// Run: node --test plugins/google-apps-script/tests/templates.test.mjs
// Each template runs whole, against stubs of the Apps Script services.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const assets = new URL('../skills/google-apps-script/assets/', import.meta.url);

function stubSheet(name, rows) {
  return {
    rows,
    getName: () => name,
    getLastRow: () => rows.length,
    getLastColumn: () => 3,
    clear: () => { rows.length = 0; },
    appendRow: row => rows.push(row),
    autoResizeColumns() {},
    getRange: (row, col, numRows) => ({
      setFontWeight() {},
      getValues: () => rows.slice(row - 1, row - 1 + numRows),
      setValues: values => rows.splice(row - 1, numRows, ...values)
    })
  };
}

function runAutomation({ dryRun = false, sheets }) {
  let source = readFileSync(new URL('spreadsheet-automation-template.js', assets), 'utf8');
  if (dryRun) source = source.replace('DRY_RUN: false,', 'DRY_RUN: true,');

  const book = Object.fromEntries(Object.entries(sheets).map(([name, rows]) => [name, stubSheet(name, rows)]));
  const emails = [];
  const sandbox = vm.createContext({
    console: { error() {} },
    Logger: { log() {} },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'me@example.com' }) },
    MailApp: { sendEmail: (to, subject, body) => emails.push(body) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: name => book[name] ?? null,
        insertSheet: name => (book[name] = stubSheet(name, []))
      })
    }
  });

  let error = null;
  try {
    vm.runInContext(`${source}\nmain();`, sandbox);
  } catch (thrown) {
    error = thrown.message;
  }
  return { error, book, email: emails.join('\n') };
}

const header = ['Date', 'Value', 'Status'];

test('the report names the sheet row each record came from, past a blank row', () => {
  const { error, book, email } = runAutomation({
    sheets: { Data: [header, ['d1', 10, 'ok'], ['', '', ''], ['d3', 30, 'ok']] }
  });

  assert.equal(error, null);
  assert.deepEqual(book.Report.rows.slice(1).map(row => [...row.slice(0, 3)]), [[2, 'd1', 10], [4, 'd3', 30]]);
  assert.match(email, /Row 4: ok \(Value: 30\)/);
});

test('more rows than the cap stops the run and leaves the last report alone', () => {
  const data = rows => [header, ...Array.from({ length: rows }, (_, i) => [`d${i}`, 1, 'ok'])];

  assert.equal(runAutomation({ sheets: { Data: data(10000) } }).error, null);

  const { error, book } = runAutomation({ sheets: { Data: data(10001), Report: [['last report']] } });
  assert.match(error, /Too many rows \(10001\)/);
  assert.deepEqual(book.Report.rows, [['last report']]);
});

test('a dry run emails the preview and leaves the spreadsheet as it was', () => {
  const { error, book, email } = runAutomation({ dryRun: true, sheets: { Data: [header, ['d1', 10, 'ok']] } });

  assert.equal(error, null);
  assert.deepEqual(Object.keys(book), ['Data']);
  assert.match(email, /Records Processed: 1/);
});

test('a missing source sheet is named, and never created', () => {
  const dry = runAutomation({ dryRun: true, sheets: {} });
  assert.match(dry.error, /"Data" not found/);
  assert.deepEqual(Object.keys(dry.book), []);

  const live = runAutomation({ sheets: {} });
  assert.match(live.error, /"Data" not found/);
  assert.deepEqual(Object.keys(live.book), ['Automation Log']);
});
