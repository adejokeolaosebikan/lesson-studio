# Host Lesson Studio for three internal testers

**Decision, December 8, 2026.** For a month of testing, rent one OVHcloud US **2027 VPS-2** in Virginia, billed month-to-month at **$10 before tax**. The plan includes 4 shared vCores, 8 GB RAM, a 75 GB NVMe disk and a public IPv4. Run the Next.js app and one Python render worker on this machine. Keep the three accounts, lessons, render queue and private MP4s in hosted Supabase. Use an existing subdomain and Cloudflare Tunnel and Access to give the three testers a private HTTPS entry point. Start with a $15 cash allowance for the month, assuming a Supabase Free project with room. The extra $5 is room for text generation and incidental usage, not a spending cap enforced by the app. [OVHcloud US plans](https://us.ovhcloud.com/vps/) · [VPS-2 configurator](https://us.ovhcloud.com/vps/configurator/?planCode=vps-2027-model2) · [US order catalog, search for vps-2027-model2](https://api.us.ovhcloud.com/1.0/order/catalog/public/vps?ovhSubsidiary=US) · [Supabase pricing](https://supabase.com/pricing) · [Cloudflare Access Free](https://www.cloudflare.com/sase/products/access/)

## What happens when someone clicks Make the video

1. The tester signs in through the website, drafts a lesson and approves its slides. The Next.js server calls the selected writing model. The app submits a video job to Supabase.
2. The Python process polls the queue every three seconds when idle. It claims one job, reads the lesson, then opens the local Next.js slide page in headless Chromium. Chrome captures each reveal state at 4K.
3. The worker obtains narrated audio and word timings, draws 1080p frames, adds captions and music, and encodes the MP4 with CPU-based FFmpeg. It uploads the MP4 into the private Supabase videos bucket and updates the job. Other jobs wait in the queue. A tester can leave the page during a render. [Worker loop and completion](../../worker/render/worker.py) · [Pipeline](../../worker/render/pipeline.py) · [Browser capture](../../worker/render/shots.py) · [Encoder](../../worker/render/video.py) · [Database queue](../../web/supabase/migrations/0007_video_library.sql)

This design keeps Adejoke's PC out of the operating path. The web process and renderer can reach each other over loopback. Video playback comes from Supabase. One failed VM temporarily takes down both the website and rendering, a reasonable trade for this three-person trial. The architecture needs no GPU or separate database server on the VM. [Storage client](../../worker/render/store.py) · [Video library](../../web/lib/video-data.ts)

## The first month in dollars

Assumptions: three testers, ten roughly 90-second outputs per person, 30 outputs retained, three full plays or downloads of each, one existing domain, US billing before tax. Separate accounts for the three testers mean app users, not three infrastructure subscriptions.

| Item | Example cost | Basis |
| --- | ---: | --- |
| One OVHcloud VPS-2 | $10.00 | US catalog lists $0 installation and $10 under default pricing. The $8.50 advertised rate uses a 12-month commitment. Choose the month-to-month term. [Order catalog](https://api.us.ovhcloud.com/1.0/order/catalog/public/vps?ovhSubsidiary=US) · [Billing and cancellation](https://docs.us.ovhcloud.com/en/account/billing/overview) |
| Supabase Free | $0 | 1 GB file storage, 500 MB database, 5 GB egress plus a separate 5 GB cached-egress allowance. A Free project allows up to 50 MB per uploaded object. Quotas already consumed by other projects in the organization reduce available headroom. [Pricing](https://supabase.com/pricing) · [File limits](https://supabase.com/docs/guides/storage/uploads/file-limits) |
| Domain and HTTPS access | $0 incremental | Reuse a subdomain already controlled by the team. Cloudflare Access Free covers a team this size. Registration of a new domain would be a separate expense. [Access pricing](https://www.cloudflare.com/sase/products/access/) · [Access setup](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) |
| Writing lessons | $0 with mock, about $0.10 in the paid example | Groq's openai/gpt-oss-120b is supported by the existing app. At $0.15 per million input tokens and $0.60 per million output tokens, 300,000 input and 90,000 output tokens across the month cost $0.099. These are budget assumptions across all requests, including revisions. Read actual token counts from the web server logs. [Groq rate card](https://console.groq.com/docs/model/openai/gpt-oss-120b) · [Provider selection](../../web/lib/ai/provider.ts) · [Usage logging](../../web/lib/ai/openai-compatible.ts) |
| Narration | $0 service charge in the sample test | The current worker uses unofficial Edge TTS. For an officially supported voice service, Azure Speech F0 includes 500,000 neural TTS characters per month where available. It requires a worker integration. [Existing voice implementation](../../worker/render/voice.py) · [Azure Speech pricing](https://azure.microsoft.com/en-us/pricing/details/speech/) |
| **Example total** | **$10.00 with mock or about $10.10 with the stated paid writing usage** | Budget **$15** for the month; check actual consumption. No paid Supabase upgrade, new domain, optional host add-ons, tax or engineering time is included. |

The bundled five-slide plan contains **1,187 narration characters**. Thirty recordings of that length are about 35,610 plain-text characters before any provider-specific counting, markup or retries. The newly rendered sample was **10,511,289 bytes**. Thirty outputs of that size occupy **315 MB**, and 90 full downloads transfer **946 MB** in decimal units. Add uploaded screenshots, older video versions, repeat plays and other project traffic. A more detailed or longer video can exceed the Free plan's 50 MB single-file limit even if plenty of total storage remains. Check the three largest renders before expanding. [Sample script](../../worker/samples/sample-lesson.json) · [Upload code](../../worker/render/store.py) · [Supabase storage limits](https://supabase.com/docs/guides/storage/uploads/file-limits)

If the team already pays for Supabase, check its existing usage and project charges before creating another project. Supabase Pro starts at $25/month; a new Pro organization with one project would put this example near **$35/month** before text usage and tax. Free projects can pause after a week of inactivity and there is a two-active-project limit. [Supabase pricing](https://supabase.com/pricing)

## Set it up together

### 1. Get a production sample working before renting the machine

Use the built web app and the worker's sample plan, with the same random RENDER_TOKEN in the web app and CLI. At commit 93202f4, a clean production build succeeded on the Mac. The unchanged worker stopped after photographing the five-slide sample and reported that Open Sans had not loaded. In a separate browser check across the 16 states, Chrome's loaded FontFace names included both `montserrat` and `openSans`. The worker searches for `open sans`; its current normalization handles underscores but leaves this spelling mismatch. [Font declarations](../../web/app/layout.tsx) · [Font check](../../worker/render/shots.py)

In a temporary copy, comparing family names without spaces produced a complete **95.63-second, 1920×1080, 30 fps H.264/AAC** MP4 with captions, narration and music. FFprobe confirmed the streams and the 10,511,289-byte size. The run took 34.6 seconds on this Mac with six drawing processes. The existing bundled preview is a different artifact, 74.63 seconds at 1280×720. Neither file establishes throughput on the proposed VPS. [Sample used for the render](../../worker/samples/sample-lesson.json) · [Existing preview](../../web/public/samples/sample-lesson.mp4) · [Worker performance notes from Adejoke's PC](../../worker/README.md)

For the shared deployment, make the font check validate the intended loaded faces and cover the built-in theme and a custom template. Different templates can use different heading and body fonts. Keep the visual check in place. Run the sample through the production build again, inspect the text and captions, and deploy that reviewed revision. The experiment above changed only a temporary copy. [Theme choices](../../web/lib/theme.ts) · [Render page](../../web/app/render/slide/RenderSlide.tsx)

### 2. Provision the VM and choose a hostname

In the US VPS-2 configurator choose **Virginia**, **Ubuntu 24.04**, an SSH key, the **one-month** option, and the included disk and network. Confirm the base price is $10 and installation $0 before ordering. The catalog also lists Oregon; checkout determines availability. Use a team-controlled billing account. Pick an existing subdomain such as `lessons.example.com` and substitute the actual hostname throughout. [Configurator](https://us.ovhcloud.com/vps/configurator/?planCode=vps-2027-model2) · [US catalog](https://api.us.ovhcloud.com/1.0/order/catalog/public/vps?ovhSubsidiary=US)

Install Git, Node 24 with npm, Python 3.12 with venv, the DejaVu fonts, and cloudflared. Clone the reviewed repository revision into `/opt/lesson-studio`. For this joint test, run the web app and worker under one unprivileged Lesson Studio Unix user. Give it write access to its work and browser-cache directories. This also lets the worker read web/.env.local, which its startup routine opens when the file exists. Prefer one active render worker for the whole test project. If Adejoke's PC points at the same queue, stop its worker before the acceptance test. [Project packages](../../web/package.json) · [Worker requirements](../../worker/requirements.txt) · [Playwright Linux setup](https://playwright.dev/python/docs/browsers) · [Cloudflare Tunnel setup](https://developers.cloudflare.com/tunnel/get-started/)

### 3. Prepare the private test project

Use a dedicated Supabase test project, or Adejoke's existing test project after checking its migrations and available capacity. On a fresh project, apply the nine SQL migrations in numerical order, 0001 through 0009. On an existing project, apply the missing migrations. They create profiles, permissions, lessons, render jobs, templates and private storage. Set the site URL to your HTTPS hostname and allow the exact `https://YOUR_HOST/auth/callback` redirect. [Migration files](../../web/supabase/migrations) · [Supabase redirects](https://supabase.com/docs/guides/auth/redirect-urls)

For a private test, turn off public sign-ups and create the three confirmed email/password users from the admin side. Mark those three rows `approved = true` in `public.profiles`. Start with the existing limit of three video jobs per person per day. This lets all three log in without configuring Google OAuth or onboarding email delivery. If the existing project serves other people, use a separate project before changing sign-up settings. [Supabase auth settings](https://supabase.com/docs/guides/auth/general-configuration) · [Admin user creation with confirmation](https://supabase.com/docs/reference/javascript/auth-admin-createuser) · [Profiles and limits](../../web/supabase/migrations/0001_init.sql) · [Queue limit](../../web/supabase/migrations/0007_video_library.sql)

### 4. Configure and start the website

Create `/opt/lesson-studio/web/.env.local` with the following entries. Generate the render token once with `openssl rand -hex 32`. The public Supabase values must be set before the production build. Scope secrets to the process that needs them. [Supabase settings](../../web/lib/supabase/env.ts) · [Render token](../../web/lib/render-token.ts) · [Next.js self-hosting](https://nextjs.org/docs/app/guides/self-hosting)

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
RENDER_TOKEN=YOUR_GENERATED_TOKEN
REQUIRE_APPROVAL=true
AI_PROVIDER=mock
```

```bash
cd /opt/lesson-studio/web
npm ci
npm run build
npm run start -- -H 127.0.0.1 -p 3100
```

Open the login page over the tunnel after step 6. Mock generates canned lesson text and lets you test the whole rendering path, including actual audio and video. For real lesson-writing tests, set `AI_PROVIDER=groq`, add a server-only `AI_API_KEY`, optionally make `AI_MODEL=openai/gpt-oss-120b` explicit, and restart the web service. If the team wants to keep its existing provider, use its own rates and logs. [AI configuration](../../web/lib/ai/provider.ts)

### 5. Configure the video worker and make a local sample on the VM

Run these from the worker directory as its service user. The example keeps the venv and work files in that user's home. For browser dependencies, allow the OS package installation step to use sudo, then install the browser as the service user so it lands in the correct cache. FFmpeg is supplied by imageio-ffmpeg. [Worker packages](../../worker/requirements.txt) · [Playwright browser dependencies](https://playwright.dev/python/docs/browsers) · [Linux caption font](../../worker/render/config.py)

```bash
cd /opt/lesson-studio/worker
mkdir -p "$HOME/.lesson-studio"
python3.12 -m venv "$HOME/.lesson-studio/venv"
source "$HOME/.lesson-studio/venv/bin/activate"
python -m pip install -r requirements.txt
sudo "$HOME/.lesson-studio/venv/bin/python" -m playwright install-deps chromium
python -m playwright install chromium
```

Give the worker its Supabase project URL, service-role or server secret key, shared render token, and local web origin. Set the four values below in the service user's private `~/.lesson-studio/worker.env` with file permissions 600. Keep the Supabase server key out of the browser and the web environment. The direct CLI uses the render token from `web/.env.local` or its process environment. [Worker settings](../../worker/render/worker.py) · [CLI settings](../../worker/render/__main__.py) · [Supabase key handling](../../worker/render/store.py)

```dotenv
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVER_SECRET
APP_URL=http://127.0.0.1:3100
RENDER_TOKEN=SAME_GENERATED_TOKEN_AS_WEB
```

```bash
python -m render samples/sample-lesson.json --out "$HOME/.lesson-studio/sample" \
  --app-url http://127.0.0.1:3100
python -m render.worker
```

The first command should create `sample/lesson.mp4` and report stage times. The second should report that it is waiting for videos. When both processes work, install the web and worker commands as **two systemd services** with their respective working directories, absolute executable paths, the unprivileged Lesson Studio user and `Restart=on-failure`. Enable both at boot. Run the worker after the web service, and restart only between jobs during the trial. Check each service with `systemctl status` and `journalctl -u`. [Worker lifecycle](../../worker/render/worker.py) · [systemd services](https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html)

### 6. Give the team a private link

If you control a domain on Cloudflare, create a self-hosted Access application for the hostname, with an Allow policy listing exactly the three testers' email addresses. Then create a named tunnel, install its connector on the VPS as a service, and map the hostname to `http://127.0.0.1:3100`. Leave port 3100 bound to loopback. The browser uses the HTTPS hostname; the worker uses localhost directly to photograph slides. Access controls who reaches the website and Supabase identifies the owner of each lesson. If the domain uses another DNS provider, a DNS record and Caddy reverse proxy with automatic HTTPS can serve the same app; the three pre-created Supabase accounts still control sign-in. [Named tunnel](https://developers.cloudflare.com/tunnel/get-started/) · [Access policy setup](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) · [Caddy HTTPS](https://caddyserver.com/docs/automatic-https)

### 7. Test the actual handoff and decide whether to keep paying

Have Adejoke drive the deployment with Nicolas alongside her. Have Richard use his own account on a different computer, with Adejoke's PC off and her local worker stopped. He should create a roughly 90-second lesson, add a screenshot, approve the slides, click Make the video, close the tab, return, play and download the result. Have a second tester queue a different lesson while that render runs. Verify both outputs belong to their respective accounts. Then reboot the idle VPS and repeat one render to prove services and credentials survive a restart. [Queue and completion](../../worker/render/worker.py) · [Private storage](../../web/supabase/migrations/0001_init.sql) · [Slide images](../../web/supabase/migrations/0009_slide_images.sql)

Record queue wait, render time, peak RAM, output size, AI token totals and remaining Supabase quotas for the first three real jobs. The web and worker are separable later if encoding makes editing unresponsive. A suggested trial target is a 90-second video completing within ten minutes while another tester edits comfortably. This is a product target for the team to choose, not a measured VPS promise. The server stays billable while rented. If the trial ends, save any desired MP4s and cancel the VPS in the provider's billing panel before renewal. [OVHcloud billing](https://docs.us.ovhcloud.com/en/account/billing/overview) · [Existing PC benchmark](../../worker/README.md)

## Other ways to run the trial

**Voice.** Start with the bundled public sample and Edge TTS to prove the infrastructure path. The test on the Mac received actual narration and word timings. Test voice generation again from the VPS before accepting it for the alpha. Edge TTS uses an unofficial online service. If the team requires a supported provider from the first hosted use, or the service refuses datacenter traffic, add Azure Speech before inviting testers. Its SDK provides word boundary text, offsets and durations, which the worker needs for captions and reveal timing. Implement the audio and timing adapter, keep rate and voice selection, and validate two voices and caption sync. A subscription key alone does not switch the existing code. Azure F0 availability and resource quotas depend on the account and region. [Current voice code](../../worker/render/voice.py) · [Azure F0](https://azure.microsoft.com/en-us/pricing/details/speech/) · [Word boundary fields](https://learn.microsoft.com/en-us/python/api/azure-cognitiveservices-speech/azure.cognitiveservices.speech.speechsynthesiswordboundaryeventargs?view=azure-python)

**Duration of the test.** For a single scheduled afternoon, DigitalOcean's bundled Basic Regular 8 GiB / 4 vCPU Droplet is $0.07143 per hour, or about **$0.43 for six hours** if destroyed at the end; the 4 GiB / 2 vCPU option is about $0.21 for six hours with less memory and CPU. Leave no billable optional resources behind. Powering off a Droplet keeps the billing clock running. OVH's $10 buys a month, including idle time, so it suits a team that wants to test on different days without rebuilding the host. OVH's smaller VPS-1 costs $5.35 month-to-month with 2 vCores and 4 GB, and gives the web app and renderer less room to share. [DigitalOcean prices](https://www.digitalocean.com/pricing/droplets) · [Billing](https://docs.digitalocean.com/products/droplets/details/pricing/) · [OVHcloud catalog](https://api.us.ovhcloud.com/1.0/order/catalog/public/vps?ovhSubsidiary=US)

**Why use Cloudflare for access and a VM for rendering?** Workers can serve Next.js using an adapter, and Cloudflare Containers can run Linux processes. The current queue expects an already-running poller. A sleeping renderer would need a mechanism that wakes it when a job arrives, supervises completion, reports failures and lets it sleep again. At today's rates, holding one 8 GiB/2 vCPU standard-3 container active all 720 hours of a 30-day month would cost about **$59.47 including the $5 plan before active CPU and extras**, assuming all allowances are available. Calculation: $5 + (8 × 720 − 25) × $0.009 for memory + (16 × 720 − 200) × $0.000252 for disk. An on-demand design could cost less, but it is a different implementation. [Cloudflare Containers pricing](https://developers.cloudflare.com/containers/platform/pricing/) · [Cloudflare on Next.js](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/) · [Existing polling behavior](../../worker/render/worker.py)

## Evidence and scope

Rates and terms checked December 8, 2026 using the first-party catalogs and documentation linked above. The recommendation assumes US billing and an existing usable subdomain. The OVH order catalog identifies the exact term, setup price, US regions and Ubuntu image; availability and applicable taxes are determined at checkout. The default-theme experiment used a clean production build of commit 93202f4 with Node 24 and Python 3.12, a scratch-only font comparison change and the real voice and FFmpeg paths. It used no live tenant credentials. No cloud instance was purchased. Remote VPS performance, Supabase login/queue/upload and the public hostname remain acceptance checks for the team. The report is the only file added to the project.
