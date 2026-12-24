# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Flask + MySQL web app for a second-hand motorcycle dealership ("Supa Auto Link"). Server-rendered Jinja templates, no JS framework. A public catalogue/inquiry site plus a login-protected admin panel for managing bikes, images, inquiries, sales, business expenses, and business settings.

## Commands

The virtualenv is `venv/` (gitignored; `.venv/` is not).

```bash
python3 -m venv venv                      # only if venv/ is missing
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env                      # first time only, then fill in values
python run.py                             # http://127.0.0.1:5000 (debug off: restart to pick up changes)
python seed_data.py                       # sample bikes (optional; skipped if any bikes exist)

python -m pytest                          # run all tests
python -m pytest tests/test_auth_decorator.py::test_admin_page_redirects_guest  # run one test
```

Use `python -m pytest`, not bare `pytest`: there is no pytest path config, so the bare command fails with `No module named 'app'`. Tests need `SECRET_KEY` and `MYSQL_PASSWORD` set (any value) because importing `app` imports `config.py`, but the current test doesn't need MySQL. No linter is configured.

Required environment variables (loaded from `.env` via python-dotenv, see `config.py`): `SECRET_KEY`, `MYSQL_PASSWORD` are mandatory and the app raises on startup if unset. Also used: `MYSQL_HOST`/`MYSQL_USER`/`MYSQL_DATABASE`, `SESSION_COOKIE_SECURE`, and `ADMIN_NAME`/`ADMIN_EMAIL`/`ADMIN_PASSWORD` (the last three seed the first admin account and are required on startup while no admin exists — password must be ≥12 chars). The default admin login in `README.md` is outdated.

MySQL must be running and reachable. There is no migration tool — schema lives in code (see below).

For deployment to the live server (backups, updating, rollback), follow `DEVELOPMENT.md`. The live database, `.env` and uploads are not in Git: never run `git clean -fdx`, `git reset --hard` or `seed_data.py` there.

## Architecture

Layered MVC. Request flow: **Routes (Blueprint classes) → Controllers → Models (extend BaseModel) → Database (raw PyMySQL) → MySQL**.

- **`app/__init__.py`** — `create_app(testing=False)` factory. Wires config, CSRF, rate limiter, upload folder, error handlers (404/413/429), security headers, and `ProxyFix` (production runs behind Nginx/Cloudflare), and registers blueprints. When not testing, it calls `Database.ensure_database()` + `Database.create_tables()` at startup.
- **`app/routes/`** — `PublicRoutes` and `AdminRoutes` are *classes* (not module-level functions). Each has `__init__` that builds a `Blueprint` and instantiates its controller, and a `register()` method that maps URLs to controller methods and returns the blueprint. Admin routes wrap handlers with `admin_required`; admin login and the public inquiry POST are additionally wrapped with `limiter.limit(...)`.
- **`app/controllers/`** — `PublicController` / `AdminController`. Instantiate model objects in `__init__` and hold all request handling + template rendering. (`admin_controller_backup.py` is a stale copy — ignore it.)
- **`app/models/`** — `User`, `Bike`, `Inquiry`, and `Expense` extend `BaseModel` (abstract, requires a `table` property; provides `find_by_id`, `find_all`, `delete_by_id`). `Settings` is standalone and only reads/updates row id=1. Models create a `Database()` (a new connection) per operation and `close()` it; each `execute()` commits immediately, so multi-statement operations are not atomic. `find_all` whitelists `ORDER BY` columns against `ALLOWED_ORDER_COLUMNS` to prevent SQL injection via sort params.
- **`app/models/database.py`** — Raw PyMySQL wrapper (`fetch_one`/`fetch_all`/`execute`, `autocommit=False`, DictCursor). Also owns the **entire schema**: `create_tables()` defines every table with `CREATE TABLE IF NOT EXISTS`, runs idempotent in-place migrations via `add_column_if_missing`/`MODIFY COLUMN`, seeds default settings row (id=1), and seeds the initial admin. To add a column, edit both the `CREATE TABLE` and an `add_column_if_missing` call, so new and existing databases both get it. For bikes, also update the explicit column lists in `Bike.save()`/`Bike.update()` and `AdminController._form_data()`.
- **`app/auth.py`** — `admin_required` decorator checks `session["admin_id"]` and `session["role"] == "admin"`, clears stale sessions, and redirects to `admin.login`.
- **Templates** — public pages extend `base.html` and expect `settings` (from `PublicController._common()`); admin pages extend `admin/base.html` and expect `new_inquiries` (from `inquiry_model.count_new()`). Every render must pass these, including validation-error re-renders.
- **Public header and footer** — `partials/public_nav.html` and `partials/footer.html` are styled by `static/css/layout.css` and `static/js/layout.js`, loaded by `base.html` on every public page. The header is exactly 5rem high; `public.css` offsets depend on it. `site.css`/`site.js` are shared with the admin panel.
- **Public page front end** — home, bikes, about and contact share `static/css/public.css` (scoped under `.page`), `static/js/public.js`, and `templates/partials/` (`public_assets.html`, `macros.html` with `bike_item`/`photo_url`/`rupees`, `visit.html`). `bike_detail.html` and admin pages still use Tailwind (CDN) + `site.css`. The JS is progressive enhancement: filters and forms must work without it, and motion must respect `prefers-reduced-motion`.
- **Catalogue filtering** — done on the server in `PublicController.bikes()`; `public.js` fetches the same URL and swaps only `[data-results]`. Bike data sent to the browser as JSON must list public fields one by one (`_compare_data`), never whole rows, because they hold purchase prices.
- **`app/extensions.py`** — shared `csrf` (Flask-WTF CSRFProtect) and `limiter` (Flask-Limiter, keyed by remote address) singletons, `init_app`-ed in the factory.

## Conventions

- **SQL safety**: always use parameterized queries (`%s` + params tuple). Table/column names interpolated into f-strings must come from trusted/whitelisted values only (see `BaseModel.find_all` and `ALLOWED_ORDER_COLUMNS`).
- **State-changing routes are POST + CSRF** (logout, delete, toggle, status updates). CSRF tokens must be included in the corresponding forms.
- **Uploads**: bike images go to `app/static/uploads/bikes/` (gitignored except `.gitkeep`), filtered by `config.ALLOWED_IMAGE_EXTENSIONS`, filenames run through `secure_filename`. Max request size is 16 MB (`MAX_CONTENT_LENGTH`). The DB stores only the filename for bike images, but `cover_image` may also be a full URL (seed data), so templates check `startswith('http')`. `settings.logo` is instead a path relative to `static/`. Uploading new gallery images on edit replaces the whole gallery.
- **Code style**: the existing code uses a distinctive vertically-spread formatting (one argument per line, blank lines between logical blocks, banner comments). Match the surrounding file's style when editing.
- **Bike status**: `available`, `sold`, or `draft` (drafts return 404 publicly; sold bikes stay viewable). Available → sold must go through the mark-as-sold form, which requires sale and purchase details. Sold → available clears `sold_price`/`sold_date`, removing the sale from reports. Sold bikes cannot be deleted.
- **Money/sales**: profit is never stored. Per-bike net profit is `sold_price - purchase_price - additional_expenses`, computed in `Bike`'s report queries. Overheads (rent, salary, etc.) live in the separate `expenses` table and are subtracted in `AdminController`, in both `sales()` and `export_sales_csv()` — keep the two in sync.
