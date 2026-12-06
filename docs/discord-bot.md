# The Discord bot

One bot runs the Abysmal Dominion Discord. It lives on the game server next to the game (docker compose service
`discord-bot`, code in `server/discord-bot/`), restarts by itself, and costs nothing extra.

| Job | What it does |
|---|---|
| **Moderation** | Removes slurs, scam links (fake Nitro / Steam gifts), invites to other servers, mass mentions, flooding and copy-paste spam, and swearing. Slurs, scams and spam give a strike: 1st a warning, 2nd a 10 minute timeout, 3rd within 24 hours a 1 hour timeout; an obvious scam is timed out at once. Swearing is only removed, with a friendly note. Every action is logged to the staff channel. Anyone who can manage messages is never moderated. |
| **Welcome and roles** | Greets each new member and points to the rules, roles and help channels. A role picker lets members add or remove **iOS / Android / Web** and **Americas / Europe / Asia-Pacific**. |
| **Live game info** | `/leaderboard` (Power or Obelisk), `/status` (server up, commanders, Covenants), `/play`. Posts when the game server goes down and comes back, and when a new commander takes #1. |
| **Announcements and support** | Posts each new entry of `public/patch-notes.json` after an update. `/faq`, and automatic answers in the help channel to common questions (account recovery, missing purchases, refunds, deleting an account, Covenants, connection problems, reporting). |

It keeps your server's layout: it finds channels by name (welcome, rules, roles, announcements, status, help,
mod-log) and you can point any job elsewhere with `/setup channel`. It never creates channels; the only things it
creates are the six picker roles, with no permissions.

## Set it up (about 10 minutes)

### 1. Create the bot
1. Go to **discord.com/developers/applications** → **New Application** → name it *Abysmal Dominion*.
2. **Bot** page:
   - **Reset Token** → copy the token. Treat it like a password: anyone with it controls the bot.
   - Turn on **SERVER MEMBERS INTENT** and **MESSAGE CONTENT INTENT** (needed for welcomes and moderation). Save.
   - Turn off **Public Bot**, so only you can add it to servers.
3. **General Information** page: copy the **Application ID**.

### 2. Invite it to your server
Open this link with your Application ID in place of `APP_ID`:

```
https://discord.com/oauth2/authorize?client_id=APP_ID&scope=bot+applications.commands&permissions=1099780156416
```

That asks for exactly: View Channels, Send Messages, Embed Links, Read Message History, Manage Messages, Manage
Roles and Timeout Members.

### 3. Put the bot's role in the right place
**Server Settings → Roles**: drag the *Abysmal Dominion* role **above** the platform and region roles (it creates them
the first time you post the picker) and above ordinary members, so it can give roles and time people out, but
**below** your admins and moderators.

Make the mod-log channel visible to staff only, and give the bot access to it.

### 4. Start it on the game server
In the Hetzner console:

```sh
cd /opt/abysmal-dominion/server
nano .env
```

Add these two lines (the guild id is your server's, from its link):

```
DISCORD_TOKEN=the-token-from-step-1
DISCORD_GUILD_ID=1578934595015938130
```

Save (Ctrl+O, Enter, Ctrl+X), then:

```sh
docker compose --profile prod up -d
docker logs server-discord-bot-1
```

The log should end with `Ready in "<your server>"` and the channel it picked for each job.

### 5. Finish in Discord
- `/setup show`: which channel does which job. Fix any with `/setup channel` (leave the channel empty to turn a job off).
- In your roles channel, run `/setup roles` to post the role picker.
- Try `/status` and `/leaderboard`.

`/setup` is only visible to members with **Manage Server**.

## Day to day

- **Patch notes**: add an entry at the top of `public/patch-notes.json` (`id`, `date`, `title`, `notes`) in the
  release that ships the change. The bot posts it within two minutes of `server/update.sh` finishing. On its very first
  start it posts only the newest entry.
- **Updates**: `server/update.sh` rebuilds the bot and restarts it when its code changed.
- **Logs**: `docker logs --tail 50 server-discord-bot-1`.
- **What it remembers** (channel choices, strikes, last #1, posted notes): `server/bot-data/state.json`.

## If something is wrong

| Log says | Fix |
|---|---|
| `DISCORD_TOKEN is not set` | Step 4, then `docker compose --profile prod up -d`. |
| `DISCORD_TOKEN is wrong` | Reset the token (step 1), update `.env`, `docker compose --profile prod up -d`. |
| `Turn on SERVER MEMBERS INTENT and MESSAGE CONTENT INTENT` | Step 1.2, then `docker restart server-discord-bot-1`. |
| Role buttons answer "I could not change that role" | Step 3: the bot's role must be above the picker roles. |
| Timeouts do not happen | The bot needs *Timeout Members* and a role above the member's highest role. |
