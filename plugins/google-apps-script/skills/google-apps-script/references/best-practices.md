# Google Apps Script - Best Practices

Detailed best practices with code examples for writing efficient and reliable Apps Script code.

## 1. Use Batch Operations for Performance

Minimise API calls by batching reads and writes:

```javascript
// Good - Single batch read
const values = sheet.getRange('A1:Z1000').getValues();

// Bad - 1000 individual reads
for (let i = 1; i <= 1000; i++) {
  const value = sheet.getRange(`A${i}`).getValue();
}
```

## 2. Cache Frequently Accessed Data

Use CacheService for temporary data (10 min default, 6 h max, 100 KB per value; entries can be evicted early, so always handle a miss):

```javascript
function getCachedData(key) {
  const cache = CacheService.getScriptCache();
  let data = cache.get(key);

  if (!data) {
    // Fetch from source
    data = JSON.stringify(expensiveOperation());
    cache.put(key, data, 600);  // 10 minutes
  }

  return JSON.parse(data);
}
```

## 3. Handle Errors Gracefully

Record the error, tell someone, then rethrow so that Google counts the run as failed. Leave `getUi()` out of a handler that a trigger can reach: it needs an open spreadsheet, and without one it throws before the error is recorded.

```javascript
const ALERT_EMAIL = 'you@example.com';

function dailyJob() {   // Trigger handler in a script bound to a spreadsheet
  try {
    run();
  } catch (error) {
    console.error(error.stack);

    const logSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Error Log');
    if (logSheet) logSheet.appendRow([new Date(), error.message, error.stack]);

    MailApp.sendEmail(ALERT_EMAIL, 'Script failed: dailyJob', error.stack);
    throw error;
  }
}
```

## 4. Respect Execution Limits

Scripts have a 6-minute timeout. For large operations:

- Process in batches
- Use triggers to split work
- Implement progress tracking

## 5. Minimise OAuth Scopes

Apps Script works out the scopes by itself until `appsscript.json` lists them. From then on the list must cover every call, or the script stops with a permission error. This manifest covers a bound script that reads its own spreadsheet, sends mail and asks for the user's address:

```json
{
  "oauthScopes": [
    "https://www.googleapis.com/auth/spreadsheets.currentonly",
    "https://www.googleapis.com/auth/script.send_mail",
    "https://www.googleapis.com/auth/userinfo.email"
  ]
}
```

| Call | Scope it needs |
|---|---|
| `SpreadsheetApp.getActiveSpreadsheet()` | `spreadsheets.currentonly` |
| `SpreadsheetApp.openById()`, `openByUrl()` | `spreadsheets` |
| `Session.getEffectiveUser().getEmail()` | `userinfo.email` |
| `ScriptApp.newTrigger()`, `getProjectTriggers()` | `script.scriptapp` |
| `DocumentApp.openById()` | `documents` |
| `MailApp` | `script.send_mail` |
| `GmailApp`, any method | `https://mail.google.com/` |
| `DriveApp`, reading | `drive.readonly` |
| `DriveApp`, creating or changing files | `drive` |

`drive.file` and the `gmail.*` scopes do not cover `DriveApp` and `GmailApp`; they suit the advanced Drive and Gmail services. Each method's scopes are in the "Authorization" part of its entry in Google's class reference.

## 6. Use PropertiesService for Persistence

Store configuration and state:

```javascript
function saveConfig(key, value) {
  const props = PropertiesService.getScriptProperties();
  props.setProperty(key, value);
}

function getConfig(key) {
  const props = PropertiesService.getScriptProperties();
  return props.getProperty(key);
}
```
