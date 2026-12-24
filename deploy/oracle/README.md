# Moving Anokha from the laptop to an Oracle Cloud server

Everything now runs on the owner's laptop. That covers the store, Seller Center and Admin (`server.ts`, port 3000), the AI Marketing web app (port 3003) and its worker, and the Cloudflare tunnel. These scripts move all of it to one Linux server and need no code changes. The website addresses stay the same.

## What is where

| Part | Kept in | Moves? |
|---|---|---|
| Main database (products, orders, sellers, users) | Firebase Firestore, Google cloud | no, only its key moves |
| Seller uploads, saved catalog copy, seller ID cards | `.media`, `.cache`, `.private` in the repository folder | yes |
| AI Marketing database and uploads | `marketing.db` + `uploads/` (SQLite) | yes |
| Keys | `.env`, `ai-marketing/.env`, Firebase service-account file | yes, Linux paths are written in |
| Domain | Cloudflare tunnel `anokha-store`, using the same tunnel id | yes, so DNS does not change |

## Server

- Oracle Cloud Always Free, **Ubuntu 24.04**, shape **VM.Standard.A1.Flex** (ARM), 4 OCPU, 24 GB RAM, 100–200 GB boot volume.
- Home region: UAE East (Dubai) or India West (Mumbai).
- No ingress rules are needed besides SSH: visitors come in through the Cloudflare tunnel, which only makes outgoing connections.
- Keep the SSH private key safe; it is the only way in.

## Steps

1. **Laptop: test pack.** The laptop keeps running.
   ```powershell
   powershell -ExecutionPolicy Bypass -File deploy\oracle\pack-laptop.ps1
   ```
   This makes `%USERPROFILE%\anokha-transfer`. That folder holds keys: never commit it or send it over chat.
2. **Copy the folder to the server.**
   ```powershell
   scp -i <key> -r "$env:USERPROFILE\anokha-transfer" ubuntu@<server-ip>:~/
   ```
3. **Server: install.** This installs Node 24.22.0, fonts, the Chromium and ffmpeg used for the daily video, cloudflared, systemd services, a check every minute and the daily backup (and a 2 GB swap file when the server has less than 4 GB of memory). It **starts nothing**: two copies running at once would post the daily video and Autopilot twice.
   ```bash
   cd ~/anokha-transfer && sudo bash setup.sh
   ```
4. **Move day.** The site is down for about 5–10 minutes.
   1. Laptop:
      ```powershell
      powershell -ExecutionPolicy Bypass -File deploy\oracle\pack-laptop.ps1 -Final
      ```
      This stops the laptop server, tunnel and watchdog, and disables their start-up. It then packs the final data.
   2. Copy the new folder again. Remove the old one on the server first.
   3. Server:
      ```bash
      cd ~/anokha-transfer && sudo bash setup.sh --go-live
      ```
      This loads the final data, starts everything and checks `https://anokhashopinghub.shop/`.
5. **Afterwards**
   - Delete `~/anokha-transfer` on the server: the keys are now in `/opt/anokha`.
   - Keep the laptop copy somewhere private, or delete it.
   - Check:
     - the store, Seller Center and Admin open;
     - a seller can upload a picture;
     - marketing shows its accounts as Connected;
     - after 3 pm PK, the daily video was made (`journalctl -u anokha-store | grep -i video`).

## Daily use

| What | Command |
|---|---|
| Status | `systemctl status anokha-store anokha-marketing anokha-marketing-worker anokha-tunnel` |
| Logs | `journalctl -u anokha-store -f` (or `-u anokha-marketing`, `-u anokha-marketing-worker`, `-u anokha-tunnel`) |
| Watchdog | every minute it asks whether the store answers, and restarts the store or the tunnel after 3 silent minutes: `journalctl -t anokha-watchdog` |
| New code | on the laptop `git bundle create code.bundle --all`, copy it, then `sudo /opt/anokha/update.sh ~/code.bundle` (or set a GitHub deploy key and run `sudo /opt/anokha/update.sh` to `git pull`) |
| Backups | `/opt/anokha/backups`, daily at 03:30, last 7 kept: files (`files-<date>.tar.gz`) and the Firestore database (`firestore/firestore-<time>.json.gz`, read back and checked after each backup). Copy one off the server now and then: `scp ubuntu@<ip>:/opt/anokha/backups/files-<date>.tar.gz .` |
| Restore one collection | `cd /opt/anokha/app && sudo -u anokha /usr/local/bin/node --import tsx scripts/firestore-backup.ts restore <backup file> <collection> --yes` (overwrites those live documents) |
| Edit keys | `sudo -u anokha nano /opt/anokha/app/.env`, then `sudo systemctl restart anokha-store` |

## Going back to the laptop

1. Stop the server copy:
   ```bash
   sudo systemctl disable --now anokha-store anokha-marketing anokha-marketing-worker anokha-tunnel
   ```
2. Copy its data back (`.media`, `.cache`, `.private`, and `marketing.db` from a backup).
3. On the laptop:
   - run `Enable-ScheduledTask "Anokha Store"`;
   - rename `start-anokha.vbs.disabled` in the Startup folder back to `start-anokha.vbs`;
   - sign in again.

Never run the laptop and the server at the same time. The tunnel would split visitors between two copies with different files, and the daily video and posts would go out twice.
