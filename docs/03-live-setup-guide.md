# Peers Leads: going live, step by step

Written 10 Dec 2026 for Jay's LinkedIn account. Live mode is **on**, so launched campaigns send real invitations and messages from your LinkedIn.

## How it finds people (like QuickLead)

You don't have to import anything. In each campaign you type who you want ("Laravel developer", "founder CEO Ahmedabad"). The campaign searches LinkedIn with your own signed-in account, adds the people it finds as leads, and searches again whenever its queue runs low. Import (CSV, profile links, search URL) is still there as an optional extra under Contacts → Import.

## Before you start: two LinkedIn limits

- **Free LinkedIn accounts get only a few personalised notes a month.** Your account showed "3 personalized invitations remaining for this month" and allows 200 characters per note. When the notes run out, Peers Leads still sends the invitation, just without a note. So put your greeting in the "If accepted" message as well.
- **No limits on our side** (Jay's decision): no daily caps, no gaps, no working hours. LinkedIn itself allows roughly 100 invitations a week and may restrict the account if it sees too much activity; Peers Leads shows LinkedIn's "invitation limit reached" as a failed step.

## Steps

1. **Start Peers Leads.** Double-click `start.bat` and open http://127.0.0.1:5180. Keep the PC on and awake while campaigns run.
2. **Check LinkedIn is connected.** LinkedIn accounts: your account should show **Connected**. If it says Signed out, open the account's settings → Connection → **Open sign-in window**, sign in, and wait. It turns Connected by itself.
3. **(Optional) Sync your connections.** Connections → **Sync connections**. It reads your real 1st-degree connections in 1–2 minutes (63 of your 65 are already synced; LinkedIn hides a couple).
4. **Create the first campaign.** Campaigns → **Create campaign** → **Invitation**.
   - **Channels:** name it "Laravel developers".
   - **Leads:** choose **Find people on LinkedIn**. Search for: `Laravel developer` (add a city, for example `Laravel developer Ahmedabad`, to narrow it down). Who: *New people (2nd and 3rd degree)*. People in total: `100` (or more). Add per search: `10`.
   - **Sequence:** click the invitation step and write the note:
     `Hi {first_name}, how are you? My name is Jay. I'd love to connect and grow our network.`
     Under **If accepted**, add a **Message** step (wait 1 day):
     `Thanks for connecting, {first_name}! I'm Jay from Peers Global. Happy to have you in my network.`
     Leave **If not accepted** as "Withdraw" after 21 days.
   - **Sending:** your account. Days and hours don't matter: there are no restrictions.
   - **Review & launch:** the red box confirms Live mode. Press **Launch**.
5. **Watch the first run.** Open the campaign. Within a few minutes, "Finds people on LinkedIn…" shows how many people were found and the leads table fills. Invitations go out one after another (each takes about 20–40 seconds in the browser), any time, with no daily cap. Check LinkedIn → My Network → Manage → Sent to see them.
6. **Second campaign.** Repeat step 4 with the name "Business owners", searching for `founder CEO` (or `business owner`, `managing director`).
7. **When people accept** (Peers Leads checks every 15 minutes), the "If accepted" message is sent the next day.
8. **When people reply,** they appear in **Inbox**, sorted (interested, question…), with an AI draft. Approve, edit or discard it. Hot leads also show on Home and in Pipeline.
9. **Stop anything at any time:** Pause a campaign on its page, or Settings → Safety → **Pause all sending**. To go back to testing, turn off Live mode there.

## Tips

- Keep one campaign per audience so each message fits the people.
- Don't use `{company}` in notes for people found by search: LinkedIn search shows their headline, not always the company.
- If an action keeps failing, LinkedIn may have changed its page. Tell Claude and the browser script will be updated.
