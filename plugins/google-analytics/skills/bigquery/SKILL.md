---
name: bigquery
description: Query the GA4 BigQuery export (events_* tables) through a BigQuery MCP server and answer questions from raw event data. Use when asked to run or write SQL against GA4 export tables, unnest event_params or items, build sessions, landing pages or session-level source/medium from raw events, reconcile BigQuery numbers with the GA4 UI by querying the export, estimate or cap query cost with a dry run, or find which dataset holds a property's export. Do NOT use for live GA4 reports via the Data API, for explaining why numbers differ without running SQL, or for setting up the BigQuery link and export - use google-analytics; for BigQuery work unrelated to GA4 data, use Google's bigquery-data-analytics plugin directly.
argument-hint: "[question about GA4 export data]"
---

# GA4 BigQuery Export Querying

The request: **$ARGUMENTS** - treat it as the query brief. With no arguments, ask what the user wants to know and over which dates.

The export's options, table naming and schema live in the google-analytics skill: read `${CLAUDE_SKILL_DIR}/../google-analytics/references/bigquery.md` whenever you need a column, record or event_params key you have not already confirmed. Ready-made SQL (sessions, landing pages, channels, ecommerce, funnels) is in `${CLAUDE_SKILL_DIR}/references/query-patterns.md` - start from it rather than writing from scratch.

## Step 1 - Confirm a BigQuery MCP server

Look for BigQuery tools (`execute_sql`, `list_dataset_ids`, `get_table_info`). Two official Google options supply them:

| Server | How | Cost controls |
|--------|-----|---------------|
| `bigquery-data-analytics` plugin (Google, MCP Toolbox over stdio, Application Default Credentials) | `/plugin install bigquery-data-analytics@claude-plugins-official` | `execute_sql` accepts `dry_run: true`; env `BIGQUERY_MAXIMUM_BYTES_BILLED` sets a hard cap; results return 50 rows unless `BIGQUERY_MAX_QUERY_RESULT_ROWS` is raised |
| Remote BigQuery MCP server `https://bigquery.googleapis.com/mcp` (OAuth) | `claude mcp add --transport http` - see the plugin README | `execute_sql_readonly` (prefer it) and `execute_sql` accept `dryRun: true`; 3-minute timeout; at most 3,000 rows per response, with `totalRows` for the full count |

Done when a BigQuery tool is callable. If none is, point the user to the plugin README's "BigQuery querying" section and stop.

## Step 2 - Locate the export

GA4 datasets are named `analytics_<property_id>`. Use `list_dataset_ids` (pass a project ID if the export lives outside the server's default project), then `list_table_ids` to find the first and last `events_` shard and whether `events_intraday_` tables exist. Always write fully qualified names: `` `project-id.analytics_123456789.events_*` ``.

Done when you know the project, dataset, the date range the shards cover, and the property time zone if timing matters (`get_table_info`, or ask).

## Step 3 - Write the query with the cost rules

The export is **date-sharded** (one table per day), not partitioned, so the shard filter is the partition filter. Every query against `events_*`:

1. Filters `_TABLE_SUFFIX BETWEEN 'YYYYMMDD' AND 'YYYYMMDD'`. A filter on `event_date` alone scans every shard.
2. Selects named columns only - `SELECT *` reads every record, including `items` and `event_params`.
3. Filters `event_name` as early as possible.
4. Extracts parameters with a scalar subquery: `(SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'page_location')`. Use `CROSS JOIN UNNEST(...)` only when you need one row per parameter or item.
5. Reads the right value column: `ga_session_id`, `engagement_time_msec`, `entrances` are `int_value`; URLs, titles and UTMs are `string_value`; `session_engaged` can be either, so `COALESCE(value.string_value, CAST(value.int_value AS STRING))`. A wrong column returns NULL silently, never an error.

Done when the SQL meets all five rules.

## Step 4 - Dry run, then run

Dry-run first: `execute_sql` with `dry_run: true` (Toolbox), or `execute_sql_readonly` with `dryRun: true` (remote server). Report bytes processed and the approximate on-demand cost (bytes / 2^40 x USD 6.25 - confirm current pricing if the user is cost-sensitive).

- Under ~10 GB: run it.
- Over ~10 GB, or above any limit the user set: show the estimate and ask before running, offering a narrower date range or fewer columns.
- Explore on one or two days with `LIMIT 100` before widening the range.

Done when the query has run and you have checked that every row arrived. On Toolbox, a result of exactly 50 rows (or the cap you set) is probably truncated: aggregate further or raise the cap. On the remote server, a `pageToken` in the response means more rows: aggregate further, or read the next page with `get_query_results`.

## Step 5 - Present

Lead with the answer, then a compact table, then the SQL in a fenced block so the user can rerun it. State the date range, the time zone assumption, whether intraday data is left out, and whether events from visitors who denied consent are counted (see UI vs BigQuery).

## Sessionisation

A session is `user_pseudo_id` + `ga_session_id`. `ga_session_id` alone repeats across users, and `CONCAT` needs strings:

```sql
CONCAT(user_pseudo_id, '.', CAST((SELECT value.int_value FROM UNNEST(event_params) WHERE key = 'ga_session_id') AS STRING)) AS session_key
```

- **Session counts**: `COUNT(DISTINCT session_key)` across the whole range. Sessions crossing midnight appear in two daily shards, so summing per-day counts overcounts.
- **Engaged sessions**: a session where any event has `session_engaged = '1'`; engagement time is `SUM(engagement_time_msec)` per session.
- **Landing page**: `page_location` of the `page_view` with `entrances = 1`, or the session's first `page_view` by `event_timestamp` (break ties with `batch_page_id`, `batch_ordering_id`, `batch_event_index`).
- **Session source/medium**: `session_traffic_source_last_click.cross_channel_campaign` matches GA4's session attribution where the column exists. Shards older than the column return NULL, not an error, so check the first shard in the range with `get_table_info`. For those older shards, take `collected_traffic_source` (or the `source`/`medium` params) from the session's first event, and treat NULL as `(direct) / (none)`.
- **`traffic_source`** is the user's first-ever acquisition - use it for user acquisition, never for sessions.

## Time and table gotchas

- `event_date` is in the property's time zone; `event_timestamp` is UTC microseconds. Convert with `DATETIME(TIMESTAMP_MICROS(event_timestamp), 'Area/City')`.
- `events_*` also matches `events_intraday_*`, but those suffixes start with `intraday_`, so a `BETWEEN` on digits excludes them. To include today, `UNION ALL` the intraday table explicitly - and leave acquisition out, since intraday lacks new-session traffic source data.
- Daily shards can be rewritten for about 72 hours after the day ends; flag figures for the last three days as provisional.

## UI vs BigQuery

Expect BigQuery counts to differ from the GA4 UI by a few percent and explain why rather than forcing a match: the UI estimates users and sessions with HyperLogLog++, applies thresholding and consent-mode modelling, and may use Google signals; the export holds the events GA4 received, exactly counted, with nothing modelled. With advanced consent mode that includes cookieless events from visitors who denied consent, so event and page-view counts include them; add `AND privacy_info.analytics_storage IS DISTINCT FROM 'No'` to leave them out (the field reads `Yes`, `No` or `Unset`). Large gaps usually mean a time zone mismatch, an intraday/daily mix, or a different user definition (`user_id` vs `user_pseudo_id`).

## Access and troubleshooting

Both servers authenticate as the user. Query jobs run in, and are billed to, the server's default project (`BIGQUERY_PROJECT` for the plugin), which may differ from the project that holds the export.

| Symptom | Fix |
|---------|-----|
| `Reauthentication is needed` / `RefreshError` | `gcloud auth application-default login`, then restart MCP servers with `/mcp` |
| Quota-project warning or `USER_PROJECT_DENIED` | `gcloud auth application-default set-quota-project YOUR_PROJECT_ID` with a project you can bill to |
| `403 Access Denied` running a query | Need BigQuery Job User (`roles/bigquery.jobUser`) on the billing project and BigQuery Data Viewer (`roles/bigquery.dataViewer`) on the export dataset; the remote server also needs MCP Tool User (`roles/mcp.toolUser`) |
| `403` reading `__TABLES__` | Expected for some roles - use `list_table_ids` |
| `Unrecognized name` on a column | `events_*` takes its schema from the most recently created matching table, whatever the suffix filter, and that table lacks the column: the export stopped before the column was added, or the name is wrong. Check that table with `get_table_info` |
| A column is NULL in the older part of the range, or `(direct) / (none)` is implausibly high there | Those shards predate the column (for example `session_traffic_source_last_click`), and BigQuery fills it with NULL. Find the first shard that has it with `get_table_info`, and use the older-shards pattern before that date |
