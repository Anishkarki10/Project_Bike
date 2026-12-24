# Development and Deployment

How to work on Supa Auto Link locally and update the live server without losing data.
For architecture and code conventions, see [CLAUDE.md](CLAUDE.md).

Words in `CAPITALS` are placeholders. Do not write real passwords, IP addresses or keys in this file.

## Where the data lives

| Data | Location | In Git? |
|---|---|---|
| Bikes, inquiries, sales, expenses, settings, admin login | MySQL database | No |
| Uploaded bike photos and logo | `app/static/uploads/bikes/` | No |
| Passwords and secret key | `.env` | No |
| Code, templates, styles | The repository | Yes |

`git pull` only changes the last row. Local and live databases are separate: a bike added on one does not appear on the other.

## Local setup

MySQL must be running.

```bash
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # then edit .env, never .env.example
python run.py               # http://127.0.0.1:5000
```

- The first start creates the database, the tables and the first admin account.
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` (12 characters or more) are only used while no admin exists. Changing them later does not change the login.
- `python seed_data.py` adds sample bikes to an empty database. Local use only.
- Restart `run.py` after changing Python or templates.
- On macOS, AirPlay Receiver also listens on port 5000. If the site does not open, turn it off or change the port in `run.py`.

## Before you push

```bash
python -m pytest
git status                  # .env must not be listed
git diff .env.example       # must show no real passwords
git add -A
git commit -m "Describe the change"
git push origin main
```

Also check the pages you changed at phone width, and with no bikes in stock.

## Update the live server

### 1. Back up

```bash
ssh YOUR_USER@YOUR_SERVER_IP
cd /PATH/TO/Project_Bike

mysqldump --single-transaction -u DB_USER -p DB_NAME > ~/backup-$(date +%F-%H%M).sql
tar -czf ~/uploads-$(date +%F-%H%M).tar.gz app/static/uploads
cp .env ~/env-backup
git log --oneline -1        # note this commit in case you need to go back
```

Use the database user and name from the server's `.env`. Check that the backup is not empty with `ls -lh ~/backup-*`.

### 2. Pull and restart

```bash
git status                  # should show no modified files
git pull --ff-only origin main
source venv/bin/activate    # or .venv
pip install -r requirements.txt
sudo systemctl restart YOUR_SERVICE
```

Find the service name with `systemctl list-units --type=service | grep -iE "gunicorn|supa|bike|flask"`.

The restart is required. It also applies any database changes from `create_tables()`.

### 3. Check

- Open the home, bikes, about and contact pages, then log in to the admin panel.
- If styles look old or broken, hard-refresh. With Cloudflare, use **Caching → Purge Everything**.
- For errors, run `sudo journalctl -u YOUR_SERVICE -n 50`.

## Go back to the previous version

```bash
git checkout PREVIOUS_COMMIT_ID
sudo systemctl restart YOUR_SERVICE
```

Data stays as it is. After fixing the problem and pushing, run `git checkout main` and update as usual.

Restore the database only if data was damaged. This replaces everything added since the backup:

```bash
mysql -u DB_USER -p DB_NAME < ~/BACKUP_FILE.sql
```

## Never run on the live server

| Command | Why |
|---|---|
| `git clean -fdx` | Deletes `.env` and all uploaded photos |
| `git reset --hard` | Erases edits made on the server |
| `DROP DATABASE`, or importing a local database | Replaces live data |
| `python seed_data.py` | Can add sample bikes to the live site |

If `git pull` reports local changes, stop and look at `git status` and `git diff` first.

## Changing the database

There is no migration tool. Edit `create_tables()` in `app/models/database.py`; it runs at every start, so each change must be safe to run again.

- Add a column in both the `CREATE TABLE` statement and an `add_column_if_missing` call.
- Do not drop or rename columns that hold live data.
- Back up the live database before deploying the change.

## Live `.env`

- Set `SESSION_COOKIE_SECURE=true` when the site uses HTTPS.
- Use a different `SECRET_KEY` from the local one. Changing it logs out all admins.
- Generate a key with `python3 -c "import secrets; print(secrets.token_hex(32))"`.
