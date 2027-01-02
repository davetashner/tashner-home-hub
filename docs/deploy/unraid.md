# Deploy on Unraid

The hub is one container. Data lives in a single folder you can back up or move (see [migrate.md](migrate.md)).

## 1. Prepare the appdata folder

```sh
mkdir -p /mnt/user/appdata/home-hub/data
chown -R 99:100 /mnt/user/appdata/home-hub/data   # nobody:users, Unraid's default
```

The container never runs as root. `compose.yaml` runs it as `PUID:PGID`, so that user must own the data folder.

## 2. Get the files

Copy `compose.yaml` and `.env.example` from the repo into `/mnt/user/appdata/home-hub/`, then:

```sh
cd /mnt/user/appdata/home-hub
cp .env.example .env
```

Edit `.env`:

```
HUB_DATA_DIR=/mnt/user/appdata/home-hub/data
PUID=99
PGID=100
HUB_PORT=3000
TZ=America/Chicago
```

## 3a. Start with the Compose Manager plugin

1. Install **Docker Compose Manager** from Community Applications.
2. Docker tab, **Add New Stack**, name it `home-hub`.
3. Edit the stack: paste `compose.yaml`; under **Edit Env File** paste your `.env`.
4. **Compose Up**.

## 3b. Or start from the CLI

```sh
cd /mnt/user/appdata/home-hub
docker compose pull
docker compose up -d
```

If the image is not published yet, clone the repo instead and run `docker compose up -d --build`.

## 3c. Photo frame folder

The idle screen shows photos from a plain folder. Mount your photo share read-only by setting
`HUB_PHOTO_DIR` in `.env` (the compose file maps it to `/media/photos-in:ro`):

```
HUB_PHOTO_DIR=/mnt/user/Photos
HUB_PHOTO_ROOTS=/media/photos-in
```

Top-level subfolders become albums. Then open **Settings > Photo library**, add `/media/photos-in`,
choose albums, and tap **Scan now**. The hub rescans every 15 minutes, never writes to the share,
and ignores symlinks, hidden files, sidecars, and videos. Paths outside `HUB_PHOTO_ROOTS` are refused.
Make sure the container user (`PUID`/`PGID`, 99:100 on Unraid) can read the share.

## 3d. Upload size limit

The image sets `BODY_SIZE_LIMIT=20M` (adapter-node's default is 512K), so a large data export
can be imported in Settings. To raise it, add `BODY_SIZE_LIMIT=50M` to `.env`; the value takes a
`K`, `M`, or `G` suffix.

## 4. Verify

```sh
docker compose ps                      # STATUS shows "healthy"
curl http://192.168.1.10:3000/healthz  # use your Unraid IP
```

Point the kiosk at `http://192.168.1.10:3000` (or a hostname such as `hub.local`).

## Updating

The image is built by GitHub Actions (`.github/workflows/publish.yml`) on every push to `main` and
pushed to `ghcr.io/davetashner/tashner-home-hub` as `main` and `sha-<short>`. The tower never builds:

```sh
git pull && docker compose -p home-hub pull && docker compose -p home-hub up -d
```

One-time setup after the first publish succeeds (pick one):

- Make the package public: GitHub > profile > Packages > `tashner-home-hub` > Package settings >
  Change visibility > Public.
- Or keep it private and run `docker login ghcr.io` on the tower with a read-only classic PAT
  (`read:packages` scope).

Pin a build with `HUB_TAG=sha-<short>` in `.env` to avoid surprise upgrades.

## Optional: HTTPS proxy (Caddy)

`deploy/caddy/Dockerfile` builds Caddy with the Route 53 DNS-01 plugin and current Alpine security
fixes. Publishing the hub image does not update the proxy: rebuild it on the tower whenever that file
changes or a scan reports Alpine CVEs. Keep the `Caddyfile` and AWS credentials on the tower only.

1. Copy `deploy/caddy/Dockerfile` over the one in `/mnt/user/appdata/home-hub/caddy/`. Compare them
   first, and keep any extra plugins or steps the tower's copy has.
2. If `compose.override.yaml` tags the image with a version (`home-hub-caddy:2.10.2`), change it to
   match the new Caddy version.
3. Rebuild without the cache, or the old `apk upgrade` layer is reused, then restart:

```sh
docker compose -p home-hub build --pull --no-cache caddy
docker compose -p home-hub run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile
docker compose -p home-hub up -d caddy
```

## Troubleshooting

- `EACCES` / "permission denied" on `/data`: the data folder is not owned by `PUID:PGID`. Re-run the `chown` above.
- Port taken: change `HUB_PORT`.
- Logs: `docker compose logs -f hub` (rotated at 3 x 10 MB).

## Backups

The hub backs itself up nightly into `backups/` under the data folder. Also include the hub appdata folder in Unraid's appdata backup. See [backup-restore.md](backup-restore.md) for retention and how to restore.
