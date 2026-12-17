"""End-to-end API test for Peers Leads (Simulation mode only).

Run:  python scripts/api_smoke_test.py
Uses the QA account from backend/.qa-credentials (create it with `php artisan leads:qa`).
"""
import json
import pathlib
import sys
import time
import urllib.error
import urllib.request

BASE = "http://127.0.0.1:8810/api"
ROOT = pathlib.Path(__file__).resolve().parents[1]
creds = json.loads((ROOT / "backend" / ".qa-credentials").read_text())
TOKEN = None
results = []


def call(method, path, body=None, expect=200):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Accept", "application/json")
    req.add_header("Content-Type", "application/json")
    if TOKEN:
        req.add_header("Authorization", "Bearer " + TOKEN)
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            raw = r.read().decode()
            status = r.status
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        status = e.code
    try:
        out = json.loads(raw)
    except Exception:
        out = raw
    if status != expect and not (expect == 200 and status == 201):
        raise AssertionError(f"{method} {path} -> {status}: {str(out)[:600]}")
    return out


def check(name, cond, detail=""):
    results.append((name, bool(cond), detail))
    print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail else ""))


def main():
    global TOKEN
    TOKEN = call("POST", "/login", {"email": creds["email"], "password": creds["password"]})["token"]
    check("login", TOKEN)

    safety = call("POST", "/settings/safety", {"fast_mode": True, "ignore_hours": True, "global_pause": False})
    check("simulation safety state", safety["live_mode"] is False and safety["fast_mode"] is True)

    acc = call("POST", "/linkedin-accounts", {"name": "QA Sender", "headline": "Business Development, Peers Global", "driver": "simulated", "timezone": "Asia/Kolkata"})
    check("add simulated LinkedIn account", acc["status"] == "connected", acc["status"])
    acc = call("PUT", f"/linkedin-accounts/{acc['id']}", {"limits": {"invite": 99, "message": 40}})
    check("limits are capped at safe max", acc["effective_limits"]["invite"] == 35, acc["effective_limits"]["invite"])
    call("PUT", f"/linkedin-accounts/{acc['id']}", {"limits": {"invite": 30}})

    kbs = call("GET", "/knowledge-bases")
    kb = kbs[0]
    call("PUT", f"/knowledge-bases/{kb['id']}", {"company_name": "Peers Global Unity", "what_you_sell": "Membership in a global network of business owners",
                                                   "who_you_help": "Business owners, founders, CEOs and CFOs", "booking_link": "https://cal.com/peers/intro",
                                                   "faqs": [{"q": "How much does it cost?", "a": "Membership starts at a yearly fee; we share details on a short call."}],
                                                   "objections": [{"q": "Already in a network", "a": "Many members are in other networks too; Peers adds cross-border referrals."}]})
    call("PUT", f"/linkedin-accounts/{acc['id']}", {"knowledge_base_id": kb["id"]})
    check("knowledge base saved and linked", True)

    imp = call("POST", "/contacts/import", {"mode": "search", "search_url": "https://www.linkedin.com/search/results/people/?keywords=founder%20ceo", "limit": 30, "new_list_name": "QA Founders", "account_id": acc["id"]})
    check("import from LinkedIn search (simulated)", imp["imported"] == 30, imp)
    rows = [{"first_name": "Riya", "last_name": "Kapoor", "job_title": "Founder & CEO", "company": "Kapoor IT Consulting", "industry": "Information Technology", "location": "Ahmedabad, India", "linkedin_url": "https://www.linkedin.com/in/riya-kapoor-qa/"},
            {"first_name": "Tom", "last_name": "Student", "job_title": "Student intern", "company": "Uni", "linkedin_url": "https://www.linkedin.com/in/tom-student-qa/"}]
    imp2 = call("POST", "/contacts/import", {"mode": "csv", "rows": rows, "list_id": imp["list_id"], "tags": ["csv"]})
    check("import CSV rows", imp2["imported"] == 2)
    page = call("GET", f"/contacts?list_id={imp['list_id']}&per_page=100&sort=icp_score")
    by_name = {c["first_name"] + c["last_name"]: c for c in page["data"]}
    check("ICP scoring ranks a founder above a student", by_name["RiyaKapoor"]["icp_score"] > by_name["TomStudent"]["icp_score"],
          f"{by_name['RiyaKapoor']['icp_score']} vs {by_name['TomStudent']['icp_score']}")

    call("POST", "/dnc", {"type": "linkedin_url", "values": "https://www.linkedin.com/in/tom-student-qa/", "reason": "QA"})
    check("do-not-contact entry added", len(call("GET", "/dnc")) >= 1)

    camp = call("POST", "/campaigns", {"name": "QA sequence", "type": "sequence", "linkedin_account_id": acc["id"], "min_icp_score": 0})
    check("create sequence campaign with default steps", camp["status"] == "draft" and len(camp["steps"]) == 2)
    added = call("POST", f"/campaigns/{camp['id']}/leads", {"list_id": imp["list_id"]})
    check("add leads from list", added["added"] == 32, added)
    launched = call("POST", f"/campaigns/{camp['id']}/status", {"status": "running"})
    check("launch campaign", launched["status"] == "running")

    log = []
    for i in range(24):
        out = call("POST", "/engine/run", {"passes": 3})
        log += out["log"]
        time.sleep(5)
    stats = call("GET", f"/campaigns/{camp['id']}")["stats"]
    print("stats:", json.dumps(stats))
    check("engine visited profiles", stats["visits"] > 0, stats["visits"])
    check("engine sent invitations", stats["invites"] > 0, stats["invites"])
    check("invites respect daily limit 30", stats["invites"] <= 30, stats["invites"])
    check("some invitations accepted", stats["accepted"] > 0, stats["accepted"])
    check("thank-you messages sent after acceptance", stats["messages"] > 0, stats["messages"])
    skipped = stats["by_status"].get("skipped", 0)
    check("DNC contact skipped", skipped >= 1, stats["by_status"])

    inbox = call("GET", "/inbox?tab=linkedin")
    check("inbox has conversations", inbox["total"] > 0, inbox["total"])
    replied = call("GET", "/inbox?tab=linkedin&filter=replied")
    check("some leads replied (simulated)", replied["total"] > 0, replied["total"])

    approve = call("GET", "/inbox?tab=approve")
    if approve["total"] == 0 and replied["total"] > 0:
        call("POST", f"/conversations/{replied['data'][0]['id']}/regenerate")
        approve = call("GET", "/inbox?tab=approve")
    check("AI drafted replies waiting for approval", approve["total"] > 0, approve["total"])
    conv = call("GET", f"/conversations/{approve['data'][0]['id']}")
    draft = [m for m in conv["messages"] if m["status"] == "pending_approval"][0]
    print("draft:", draft["body"][:200])
    after = call("POST", f"/messages/{draft['id']}/approve", {"body": draft["body"]})
    check("approve AI draft sends it", any(m["id"] == draft["id"] and m["status"] == "sent" for m in after["messages"]))

    sim = call("POST", f"/conversations/{conv['id']}/simulate-reply", {"body": "Sure, happy to talk. When works for you?"})
    check("interested reply is classified", sim["category"] == "interested", sim["category"])
    check("interested lead marked hot", sim["hot"] is True)

    boards = call("GET", "/pipeline/boards")
    board = call("GET", f"/pipeline/boards/{boards[0]['id']}")
    stage_meeting = [s for s in board["board"]["stages"] if "Meeting" in s["name"]][0]
    call("POST", f"/conversations/{conv['id']}/move", {"pipeline_stage_id": stage_meeting["id"]})
    contact = call("GET", f"/contacts/{conv['contact_id']}")
    check("moving card to Meeting stage updates lead status", contact["lead_status"] == "meeting", contact["lead_status"])

    rem = call("POST", "/reminders", {"conversation_id": conv["id"], "type": "reminder", "details": "Call back", "scheduled_for": "2026-12-20T10:00:00Z"})
    check("reminder created", rem["id"] > 0)
    sched = call("POST", "/reminders", {"conversation_id": conv["id"], "type": "scheduled_message", "details": "Hi, checking in as promised!", "scheduled_for": "2020-01-01T10:00:00Z"})
    call("POST", "/engine/run", {"passes": 1})
    rems = call("GET", "/reminders?status=all")
    check("scheduled message sent by engine", any(r["id"] == sched["id"] and r["status"] == "sent" for r in rems))

    sig = call("POST", "/social-signals", {"name": "Founders hiring", "type": "keyword", "query": "business network", "linkedin_account_id": acc["id"]})
    sigs = call("GET", "/social-signals")
    check("social signal captured posts and people", sigs["stats"]["contacts"] > 0, sigs["stats"])

    t = call("POST", "/templates", {"type": "message", "name": "QA template", "body": "Hi {first_name}, QA here."})
    check("template created", t["id"] > 0)
    call("POST", "/templates", {"type": "invitation", "name": "too long", "body": "x" * 301}, expect=422)
    check("invitation note > 300 chars rejected", True)

    prev = call("POST", "/campaigns/preview", {"text": "Hi {first_name} from {company}!"})
    check("message preview personalises", "{first_name}" not in prev["text"], prev["text"])

    test = call("POST", "/knowledge-bases/test-reply", {"kb": {"company_name": "Peers Global Unity", "booking_link": "https://cal.com/peers/intro", "faqs": [], "objections": [], "writing_style": {}},
                                                     "history": [{"direction": "out", "body": "Hi Alex, would you like to join Peers Global?"}, {"direction": "in", "body": "How much does it cost?"}]})
    check("test replies sandbox answers", bool(test["reply"]), test["category"])

    dash = call("GET", "/dashboard")
    check("dashboard KPIs", dash["kpis"]["invites"] > 0 and len(dash["funnel"]) == 5, dash["kpis"])

    call("POST", f"/campaigns/{camp['id']}/status", {"status": "paused"})
    before = call("GET", f"/campaigns/{camp['id']}")["stats"]["actions"]
    call("POST", "/engine/run", {"passes": 2})
    after_p = call("GET", f"/campaigns/{camp['id']}")["stats"]["actions"]
    check("paused campaign takes no new actions", {k: v for k, v in before.items() if k != "reply"} == {k: v for k, v in after_p.items() if k != "reply"})

    for t2 in ["warmup", "invitation", "message", "inmail", "email_finder"]:
        c = call("POST", "/campaigns", {"name": f"QA {t2}", "type": t2, "linkedin_account_id": acc["id"]})
        check(f"create {t2} campaign", c["type"] == t2 and len(c["steps"]) >= 1)

    call("POST", "/settings/safety", {"live_mode": True, "confirm": "wrong"}, expect=403)
    check("QA admin cannot switch Live mode (owner only)", True)

    failed = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
