# Monster Hunter Guild — free starter

A mobile-first, installable web app starter for a community hunter companion.

## Included

- Email/password registration and sign-in through Supabase Auth
- Multiple characters per account
- Saved health and stamina
- Hunter Rank derived from approved quest points (initially 100 points per HR)
- Quest submissions and administrator approval
- Administrator equipment workshop with armor, elemental resistances, gear effects, and HR unlock requirement
- Per-character equipment slots
- Server-side catalogue filtering so players only receive items unlocked by their selected hunter
- PWA manifest and service worker

## Free services

- Supabase Free: database and authentication
- GitHub: source-code repository
- Cloudflare Pages or Vercel Hobby: static hosting

Free tiers have limits and can change. A custom domain is optional and usually costs money. You can launch using the free provider subdomain.

## 1. Create Supabase project

1. Create a free project at https://supabase.com/
2. Open **SQL Editor** in the Supabase dashboard.
3. Run the complete `supabase/schema.sql` file.
4. Open **Project Settings → API** (or API Keys) and copy the Project URL and publishable/anon key.
5. Never use the `service_role` / secret key in this browser application.

## 2. Run locally

This is a static web app. You need a local web server because browser modules and service workers do not work reliably from `file://`.

For example, with Python installed:

```bash
python -m http.server 8000
```

Then visit http://localhost:8000.

On first launch, paste your Supabase Project URL and anon/publishable key into the setup screen. This configuration is stored in that browser.

## 3. Make your account the Guild administrator

1. Register your own account through the app.
2. Confirm your email if Supabase email confirmation is enabled.
3. In Supabase SQL Editor, run the following, replacing the email:

```sql
update public.profiles
set role = 'admin'
where email = 'you@example.com';
```

4. Sign out and sign back in. The Guild Workshop tab will appear.

Do not expose the Supabase service-role key. The supplied policies use Row Level Security and the public anon key.

## 4. Publish free

1. Create a GitHub repository and upload the contents of this folder.
2. Connect the repository to Cloudflare Pages or Vercel.
3. Choose a static/no-build project. The root directory is `/`; there is no build command and the output directory is `/`.
4. Deploy. Use the free HTTPS URL provided by the host.
5. Open the URL on a phone and choose **Add to Home Screen** / **Install app**.

## Progression rule

The starter uses `HR = 1 + floor(approved_HR_points / 100)`. Quest points are awarded only after an administrator approves a submission. This is an initial transparent rule, not an official Monster Hunter progression formula. Adjust the SQL RPC and `rankFromXp()` together if you choose a different progression curve.

## Important next steps before a public launch

- Configure Supabase Auth email confirmation, password recovery, and allowed redirect URLs.
- Add rate limits / anti-spam controls for public signups and quest submissions.
- Add admin audit logs and a way to edit/delete catalogue entries.
- Add full abnormal-status resistance fields to item data if equipment should modify them.
- Add weapon-specific stats (attack, affinity, element, sharpness, ammo/ coatings) according to the game system you intend to support.
- Test RLS policies with two separate player accounts and one admin account.
- Review Monster Hunter intellectual-property and fan-content guidelines. This is an unofficial companion; do not use official logos/artwork or imply endorsement.

## Notes

The app is a working starter scaffold, not a deployed live service. You must create the Supabase project, run the schema, set your own administrator account, and deploy the files. The first version intentionally keeps the public item catalogue read path behind the `get_unlocked_items` database function.
