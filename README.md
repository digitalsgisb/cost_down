# Cost Down dashboard with PostgreSQL 18

For databases created before monthly plans were introduced, back up the database first.
With the database running and the dashboard stopped, upgrade from PowerShell in this folder.

    Get-Content -Raw .\db\003_monthly_plans.sql | docker compose exec -T db psql -X -U postgres -d cost_down -v ON_ERROR_STOP=1

The migration preserves monthly actuals, converts each recurring plan into monthly entries
and assigns each one-time plan to the first eligible month. If any prior totals cannot be
reconciled with the dates it rolls back. Fresh installations already have both columns.

Start Docker Desktop with Linux containers. From PowerShell in `cost_down_new` run

    docker compose up -d --build --wait

Open [Cost Down](http://127.0.0.1:3002). Run the same command to rebuild after
editing the project. Close the terminal once both containers are healthy.

The current installation keeps the accounts and data migrated from the
`cost-down-new` PGlite dashboard. A clean installation has the default catalog
and no accounts. On a clean installation create the first administrator with

    docker compose exec dashboard node server/create_admin.js

| Task | Command |
| --- | --- |
| Check status | `docker compose ps` |
| Test a read from the activity table | `Invoke-RestMethod http://127.0.0.1:3002/api/health` |
| Check database version | `docker compose exec db psql -U postgres -d cost_down -c "SELECT version();"` |
| View logs | `docker compose logs --tail 50` |
| Stop | `docker compose stop` |
| Start | `docker compose up -d --wait` |

The dashboard uses `server/index.js` and the PostgreSQL driver to connect to
`db:5432/cost_down` through the private Compose network. The app uses a dedicated
role, `cost_down_app`. Its random password is generated on first initialization.
The local Windows PostgreSQL service and the development settings in `.env`
are separate. Windows can still use its own port 5432. The web interface
listens on 127.0.0.1 only. Keep this restriction while demo accounts exist.
Docker retains the local dashboard's leader permissions.

### Storage and backups

Keep all three volumes together. `cost-down-postgres_pgdata` stores PostgreSQL,
`cost-down-postgres_login` holds the app login secret, and
`cost-down-postgres_audit` stores the audit log. Rebuilding preserves them.
Avoid `docker compose down -v`, volume removal and Docker resets.

The previous PGlite volume `cost-down-new_dashboard-data` remains independent
as a snapshot from the switch. It does not receive new edits. The older
`cost-down` project is separate too. Run the PostgreSQL service for daily use.

To back up an installed PC, close the dashboard for all users and run in PowerShell

    $out = Join-Path $HOME ("CostDown-backup-" + (Get-Date -Format yyyyMMdd-HHmmss))
    New-Item -ItemType Directory -Path $out -ErrorAction Stop
    docker compose stop dashboard
    if ($LASTEXITCODE) { throw "Stop failed" }
    try {
        docker compose exec -T db pg_dump -U postgres -d cost_down -Fc -f /tmp/cost-down.dump
        if ($LASTEXITCODE) { throw "Database backup failed" }
        docker compose cp db:/tmp/cost-down.dump "$out\cost-down.dump"
        if ($LASTEXITCODE) { throw "Could not copy database backup" }
        docker compose cp dashboard:/app/data/. "$out"
        if ($LASTEXITCODE) { throw "Could not copy audit files" }
    } finally {
        docker compose up -d --wait
    }

Keep this backup private. It contains activity records and account password hashes.


### Run on another Windows PC

Copy and extract the whole `CostDown-Postgres-PC.zip` package to a PC with
Docker Desktop running Linux containers. Run `Start-Cost-Down.cmd` and follow the
admin prompts. This offline package contains images from the time of export,
a Compose file, instructions and the launcher. It does not include live data,
audit history or credentials. Each PC has an independent database. Changes made
on another PC do not appear on this server.

### Optional development modes

`npm ci`, `npm --prefix front ci` and `npm run build` prepare a local Node.js 22+
development environment. Native development uses port 3001 by default. Docker publishes the dashboard on port 3002.
`npm start` uses the separate PostgreSQL connection in `.env`. The legacy
`npm run start:local` command still uses PGlite under
`%LOCALAPPDATA%\CostDownLocal` for development. Docker excludes that dependency.
