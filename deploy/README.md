# Putting Lesson Studio on a rented server

None of this has been run on a real server yet. Expect small surprises; tell Claude the exact error text and fix them one at a time.

You will need: a Google Cloud account (a free trial is fine), a private GitHub repository (this one), a fresh Supabase project, your Anthropic key.
(The same files work on Hetzner or any Ubuntu 24.04 server; only steps 1 to 3 differ. Hetzner's version: Ubuntu 24.04, CX23, paste the public key when
creating the server, then log in as `root` instead of `lesson-studio-server` and skip `sudo -i`.)

## 1. Rent the server on Google Cloud (about 20 minutes, you)
Screen names below are from memory and Google changes them. If one differs, tell Claude what you see.
1. Go to console.cloud.google.com, sign in, and **activate the free trial** (a card is required; it should not be charged during the trial).
2. Create a **project** named `lesson-studio` (a folder that groups the server and the bill).
3. **Compute Engine, VM instances, Create instance**:
   - Name: `lesson-studio`.
   - Region: a European one near you (for example `europe-west1`). Zone: any.
   - Machine configuration: **E2**, type **e2-medium** (2 vCPU, 4 GB). Read the **monthly estimate** on the right before continuing.
   - Boot disk: **Change**, operating system **Ubuntu**, version **Ubuntu 24.04 LTS**, size **40 GB**, **Balanced** disk.
   - Firewall: tick **Allow HTTP traffic** and **Allow HTTPS traffic**.
   - Create.
4. Add your login key: open the VM's page, **Edit**, find **SSH Keys**, **Add item**, paste the public key line (starts `ssh-ed25519`, ends
   `lesson-studio-server`), **Save**. The last word of the line becomes your login name on the server.
5. Give it a fixed address: **VPC network, IP addresses**, find the VM's external address and change its type from **Ephemeral** to **Static**
   (name it `lesson-studio`). Copy the address.

## 2. First login (you)
In PowerShell on your PC (replace `1.2.3.4` with the server's address):

```powershell
ssh -i $HOME\.ssh\lesson-studio-server lesson-studio-server@1.2.3.4
```

Answer `yes` to the question about the fingerprint. Then become the all-powerful user on the server:

```bash
sudo -i
```

## 3. Install the system pieces (you paste, about 5 minutes)
The repository is private, so the server can't download it yet. Copy just the `deploy` folder from your PC. In a SECOND PowerShell window on your PC:

```powershell
scp -i $HOME\.ssh\lesson-studio-server -r C:\Users\adejo\dev\lesson-studio\deploy lesson-studio-server@1.2.3.4:/tmp/deploy
```

Then on the server (still as root after `sudo -i`):

```bash
bash /tmp/deploy/setup-server.sh
```

It prints a public key at the end. In GitHub: repository **Settings, Deploy keys, Add deploy key**, paste it, leave write access OFF.

## 4. Get the code and the settings (you paste, Claude helps)
On the server, as root:

```bash
sudo -iu lesson git clone git@github.com:adejokeolaosebikan/lesson-studio.git /opt/lesson-studio
cp /opt/lesson-studio/deploy/web.env.example /etc/lesson-studio/web.env
cp /opt/lesson-studio/deploy/worker.env.example /etc/lesson-studio/worker.env
nano /etc/lesson-studio/web.env       # fill in the values, save with Ctrl+O, exit with Ctrl+X
nano /etc/lesson-studio/worker.env    # the same RENDER_TOKEN; the service-role key
chown root:lesson /etc/lesson-studio/*.env && chmod 640 /etc/lesson-studio/*.env
```

Make `RENDER_TOKEN` with `openssl rand -hex 32` and use the same value in both files. The values come from the new Supabase project
(Project settings, API). Do not paste any of these keys into a chat.

## 5. Build, start, and put the front door in (you paste)
```bash
sudo -iu lesson bash /opt/lesson-studio/deploy/deploy.sh
cp /opt/lesson-studio/deploy/lesson-web.service /opt/lesson-studio/deploy/lesson-worker.service /etc/systemd/system/
cp /opt/lesson-studio/deploy/Caddyfile /etc/caddy/Caddyfile
systemctl daemon-reload
systemctl enable --now lesson-web lesson-worker
systemctl restart caddy
systemctl status lesson-web lesson-worker --no-pager
```

Open `http://<the server address>` in a browser. You should see the login page. (Sign-in itself needs https and a domain; that comes later.)

## 6. Check the risky parts
- `journalctl -u lesson-worker -f` shows the video maker's log. Press Ctrl+C to stop watching.
- Claude will help you make one test video and time it.

## Later: updating
```bash
sudo -iu lesson bash /opt/lesson-studio/deploy/deploy.sh
```
