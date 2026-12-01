# ARUNJATI — Boarding House Management System

A Google Apps Script web application for managing boarding houses, tenants, rental payments and financial reporting. Portfolio edition by [Galeryarya](https://github.com/Galeryarya).

## Features

- Multi-property and room management, tenant records and rental periods
- Payments, deposits, outstanding balances, income and expenses
- Dashboard, reports, activity logs and backups
- Google Sheets database and Google Drive document storage
- Responsive HTML/CSS/JavaScript interface and session authentication

## Architecture

Browser → `google.script.run` → Apps Script → Google Sheets / Drive.

| File | Responsibility |
| --- | --- |
| Code.gs | Web entry point and API routing |
| Database.gs | Configuration, schema, persistence, setup and legacy migration |
| Utils.gs | Common helpers and date handling |
| Auth.gs | Authentication and sessions |
| Services.gs | Business logic, reporting and storage |
| Index.html | HTML layout |
| Styles.html | CSS |
| Script.html | Client JavaScript |

## Installation

1. Create a new Apps Script project and a separate empty Google Spreadsheet. Copy the `.gs` and `.html` files into the editor with matching names.
2. In Project Settings → Script Properties, set `SPREADSHEET_ID` to your own spreadsheet ID and `INITIAL_SECURITY_KEY` to a unique strong secret (at least 16 characters).
3. Run `setupDatabase_` from the editor and authorize the required services. Run `jalankanInisialisasiKey_` from the editor; successful initialization removes the temporary property.
4. Deploy as a web app with access limited to intended users. Test with dummy records before using real data.

## Privacy and limitations

No production database, credentials or tenant documents are included. Administrative initialization functions are private to Apps Script server-side code. This is a source-code portfolio, not a hosted demo. Syntax checked locally; deployment and integration tests in Google Apps Script are still required. The original authentication and business logic are largely retained; this is not a comprehensive security audit.
