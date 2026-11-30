#!/usr/bin/env python3
"""Operator-only legacy proposal reconciliation. No mutation by default.
Uses psycopg 3 on a trusted host; never run in the web application.
"""
import argparse
from collections import defaultdict
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import uuid

MAX_ROWS = 5000
NUMBER = re.compile(r"PROP-([0-9]{4})-([0-9]{1,12})$")
STATUSES = {"draft", "sent", "viewed", "signed", "rejected"}
LOCKS = """LOCK TABLE public.proposals, public.proposal_versions,
 public.proposal_signatures, public.contracts, public.documents, public.profiles
 IN SHARE ROW EXCLUSIVE MODE"""
SNAPSHOT = """
SELECT p.id::text AS id,p.deal_id::text AS deal_id,p.number,p.version,p.status,
 p.created_at::text AS created_at,
 (p.status='draft' AND p.sent_at IS NULL AND p.viewed_at IS NULL AND p.signed_at IS NULL
  AND coalesce(p.interaction_status,'draft')='draft' AND p.allow_signature IS NOT TRUE
  AND NOT EXISTS(SELECT 1 FROM public.proposal_versions v WHERE v.proposal_id=p.id)
  AND NOT EXISTS(SELECT 1 FROM public.proposal_signatures s WHERE s.proposal_id=p.id)
  AND NOT EXISTS(SELECT 1 FROM public.contracts c WHERE c.proposal_id=p.id)
  AND NOT EXISTS(SELECT 1 FROM public.documents d WHERE d.entity_type='proposal' AND d.entity_id=p.id)
 ) IS TRUE AS eligible,
 encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex') AS row_hash,
 encode(sha256(convert_to((to_jsonb(p)-ARRAY['number','version','updated_at'])::text,'UTF8')),'hex') AS invariant_hash
 FROM public.proposals p WHERE p.organization_id=%s ORDER BY p.id LIMIT 5001
"""

def fail(code):
    raise ValueError(code)

def digest(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(",",":"),ensure_ascii=True).encode()).hexdigest()

def group_rows(rows, key):
    groups = defaultdict(list)
    for row in rows:
        k = key(row)
        if k is not None:
            groups[k].append(row)
    return {k:v for k,v in groups.items() if len(v)>1}

def groups(rows):
    return (group_rows(rows,lambda r:r["number"] if isinstance(r["number"],str) and r["number"].strip() else None),
            group_rows(rows,lambda r:(r["deal_id"],r["version"]) if r["deal_id"] is not None and r["version"] is not None else None))

def snapshot_digest(rows):
    return digest(sorted(rows,key=lambda r:r["id"]))

def select_changes(group):
    if any(r["status"] not in STATUSES for r in group):
        fail("UNKNOWN_LIFECYCLE")
    issued = [r for r in group if r["status"]!="draft"]
    if len(issued)>1:
        fail("MULTIPLE_ISSUED_RECORDS")
    keep = issued[0] if issued else min(group,key=lambda r:(r["created_at"] is None,r["created_at"] or "",r["id"]))
    changed = [r for r in group if r["id"]!=keep["id"]]
    if any(r["eligible"] is not True or r["status"]!="draft" for r in changed):
        fail("DRAFT_HISTORY_PROTECTED")
    return changed

def make_plan(rows, target, org, actor):
    if not rows or len(rows)>MAX_ROWS or len({r["id"] for r in rows})!=len(rows):
        fail("UNSAFE_SCOPE")
    number_groups,version_groups = groups(rows)
    max_number,max_version=defaultdict(int),defaultdict(int)
    for r in rows:
        match=NUMBER.fullmatch(r["number"] or "")
        if match:
            max_number[match[1]]=max(max_number[match[1]],int(match[2]))
        if r["deal_id"] and r["version"] is not None:
            if type(r["version"]) is not int:
                fail("INVALID_VERSION")
            max_version[r["deal_id"]]=max(max_version[r["deal_id"]],r["version"])
    changes={}
    def change(row):
        return changes.setdefault(row["id"],{"id":row["id"],"old_number":row["number"],"old_version":row["version"],
            "new_number":row["number"],"new_version":row["version"],"invariant_hash":row["invariant_hash"]})
    for number, members in sorted(number_groups.items()):
        match=NUMBER.fullmatch(number)
        if not match:
            fail("NONCANONICAL_DUPLICATE_NUMBER")
        year=match[1]
        for r in sorted(select_changes(members),key=lambda r:r["id"]):
            max_number[year]+=1
            if max_number[year]>999999999999:
                fail("NUMBER_OVERFLOW")
            change(r)["new_number"]=f"PROP-{year}-{max_number[year]:04d}"
    for (deal,version),members in sorted(version_groups.items()):
        if type(version) is not int or version<1:
            fail("INVALID_DUPLICATE_VERSION")
        for r in sorted(select_changes(members),key=lambda r:r["id"]):
            max_version[deal]+=1
            if max_version[deal]>2147483647:
                fail("VERSION_OVERFLOW")
            change(r)["new_version"]=max_version[deal]
    projected=[dict(r,number=changes[r["id"]]["new_number"],version=changes[r["id"]]["new_version"])
               if r["id"] in changes else r for r in rows]
    if any(groups(projected)):
        fail("PROJECTION_DUPLICATES")
    plan={"format":1,"target":target,"organization":org,"actor":actor,
          "before":snapshot_digest(rows),"row_count":len(rows),"changes":sorted(changes.values(),key=lambda r:r["id"]),
          "original_groups":[len(number_groups),len(version_groups)]}
    return plan

def summary(plan):
    return {"digest":digest(plan),"rows":plan["row_count"],"drafts":len(plan["changes"]),
        "new_numbers":sum(c["old_number"]!=c["new_number"] for c in plan["changes"]),
        "new_versions":sum(c["old_version"]!=c["new_version"] for c in plan["changes"]),
        "original_duplicate_groups":plan["original_groups"]}

def require_target():
    from psycopg.conninfo import conninfo_to_dict
    dsn=os.environ.get("CRM_LEGACY_REPAIR_DSN","")
    host=os.environ.get("CRM_LEGACY_REPAIR_TARGET_HOST","")
    database=os.environ.get("CRM_LEGACY_REPAIR_TARGET_DATABASE","")
    org=str(uuid.UUID(os.environ["CRM_LEGACY_REPAIR_ORG"]))
    actor=str(uuid.UUID(os.environ["CRM_LEGACY_REPAIR_ACTOR"]))
    p=conninfo_to_dict(dsn)
    if not host or not database or p.get("host")!=host or p.get("dbname")!=database or any(k in p for k in ("hostaddr","service","servicefile","options")) or "," in host:
        fail("TARGET_MISMATCH")
    if host=="127.0.0.1":
        if os.environ.get("CRM_LEGACY_REPAIR_ISOLATED")!="true" or database!="crm_transactions_test":
            fail("LOCAL_TARGET_NOT_ISOLATED")
    elif p.get("sslmode")!="verify-full" or not re.fullmatch(r"db\.[a-z0-9]{20}\.supabase\.co",host):
        fail("TLS_TARGET_NOT_VERIFIED")
    return dsn,{"host":host,"database":database,"port":p.get("port","5432")},org,actor

def read_private(path):
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW)
    with os.fdopen(fd,"r",encoding="utf-8") as f:
        s=os.fstat(f.fileno())
        if not stat.S_ISREG(s.st_mode) or s.st_uid!=os.getuid() or s.st_mode&0o077 or s.st_size>16*1024*1024:
            fail("UNSAFE_PRIVATE_FILE")
        return json.load(f)

def write_private(path,data):
    # Refuse overwrite and symlink traversal; the directory must be operator-private.
    p=Path(path)
    s=p.parent.stat()
    if s.st_uid!=os.getuid() or s.st_mode&0o077 or not stat.S_ISDIR(s.st_mode):
        fail("UNSAFE_PRIVATE_DIRECTORY")
    fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
    with os.fdopen(fd,"w",encoding="utf-8") as f:
        json.dump(data,f,sort_keys=True,separators=(",",":"))
        f.write("\n")
        f.flush()
        os.fsync(f.fileno())
    dfd=os.open(p.parent,os.O_RDONLY|os.O_DIRECTORY)
    try:
        os.fsync(dfd)
    finally:
        os.close(dfd)

def snapshot(conn,org,actor,locked=False):
    from psycopg.rows import dict_row
    conn.execute("SET LOCAL timezone='UTC'")
    conn.execute("SET LOCAL lock_timeout='5s'")
    conn.execute("SET LOCAL statement_timeout='60s'")
    if locked:
        conn.execute(LOCKS)
    if conn.execute("SELECT to_regclass('crm_internal.proposal_number_counters') IS NOT NULL").fetchone()[0]:
        fail("POST_CUTOVER_REPAIR_UNSUPPORTED")
    if not conn.execute("SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=%s AND organization_id=%s AND role='admin' AND status='active')",(actor,org)).fetchone()[0]:
        fail("ACTIVE_ADMIN_REQUIRED")
    # Only the established BEFORE UPDATE timestamp trigger is permitted.
    triggers=conn.execute("""SELECT t.tgname,p.proname,t.tgenabled FROM pg_trigger t
      JOIN pg_proc p ON p.oid=t.tgfoid WHERE t.tgrelid='public.proposals'::regclass
      AND NOT t.tgisinternal AND (t.tgtype::integer & 16)=16 AND t.tgenabled<>'D'""").fetchall()
    if any(t!=("update_proposals_updated_at","update_updated_at_column","O") for t in triggers):
        fail("UNREVIEWED_UPDATE_TRIGGER")
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(SNAPSHOT,(org,))
        rows=cur.fetchall()
    if len(rows)>MAX_ROWS:
        fail("UNSAFE_SCOPE")
    return rows

def apply_mapping(conn,org,rows,changes,reverse=False):
    by_id={r["id"]:r for r in rows}
    seen=set()
    before,after=("new","old") if reverse else ("old","new")
    for item in changes:
        row=by_id.get(item["id"])
        if not row or item["id"] in seen or row["eligible"] is not True or row["status"]!="draft" or row["invariant_hash"]!=item["invariant_hash"] or row["number"]!=item[before+"_number"] or row["version"]!=item[before+"_version"]:
            fail("ROW_DRIFT")
        seen.add(item["id"])
        result=conn.execute("""UPDATE public.proposals SET number=%s,version=%s
          WHERE id=%s AND organization_id=%s AND status='draft'
          AND number IS NOT DISTINCT FROM %s AND version IS NOT DISTINCT FROM %s RETURNING id""",
          (item[after+"_number"],item[after+"_version"],item["id"],org,item[before+"_number"],item[before+"_version"])).fetchall()
        if len(result)!=1:
            fail("UPDATE_UNCONFIRMED")

def verify_mapping(before_rows,after_rows,changes,reverse=False):
    expected={r["id"]:r for r in before_rows}
    actual={r["id"]:r for r in after_rows}
    if expected.keys()!=actual.keys():
        fail("ROW_SET_CHANGED")
    mapped={c["id"]:c for c in changes}
    direction="old" if reverse else "new"
    for key,row in expected.items():
        new=actual[key]
        if key in mapped:
            c=mapped[key]
            if new["invariant_hash"]!=row["invariant_hash"] or new["number"]!=c[direction+"_number"] or new["version"]!=c[direction+"_version"] or new["eligible"] is not True:
                fail("NON_IDENTIFIER_DATA_CHANGED")
        elif new!=row:
            fail("UNRELATED_ROW_CHANGED")
    return [len(g) for g in groups(after_rows)]

def main():
    import psycopg
    parser=argparse.ArgumentParser()
    parser.add_argument("mode",choices=("plan","apply","verify","rollback"))
    parser.add_argument("--plan")
    parser.add_argument("--receipt")
    parser.add_argument("--output")
    parser.add_argument("--approve-digest")
    args=parser.parse_args()
    dsn,target,org,actor=require_target()
    if args.mode in ("apply","rollback") and os.environ.get("CRM_LEGACY_REPAIR_ALLOW_APPLY")!="true":
        fail("MUTATION_NOT_AUTHORIZED")
    with psycopg.connect(dsn,connect_timeout=5) as conn:
        if args.mode in ("plan","verify"):
            conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        rows=snapshot(conn,org,actor,args.mode in ("apply","rollback"))
        if args.mode=="plan":
            if not args.output:
                fail("PRIVATE_PLAN_PATH_REQUIRED")
            plan=make_plan(rows,target,org,actor)
            write_private(args.output,plan)
            result={"status":"PLAN_ONLY",**summary(plan)}
        else:
            if not args.plan or not args.approve_digest:
                fail("REVIEWED_PLAN_REQUIRED")
            plan=read_private(args.plan)
            approved=digest(plan)
            if plan.get("format")!=1 or approved!=args.approve_digest or plan.get("target")!=target or plan.get("organization")!=org or plan.get("actor")!=actor:
                fail("PLAN_BINDING_MISMATCH")
            if args.mode=="apply":
                if not args.output or not plan["changes"] or make_plan(rows,target,org,actor)!=plan:
                    fail("PLAN_STALE_OR_EMPTY")
                apply_mapping(conn,org,rows,plan["changes"])
                after=snapshot(conn,org,actor)
                if verify_mapping(rows,after,plan["changes"])!=[0,0]:
                    fail("DUPLICATES_REMAIN")
                receipt={"format":1,"plan_digest":approved,"before":plan["before"],"after":snapshot_digest(after),"target":target,"organization":org,"actor":actor}
                # Journal is durable before the database commit. If commit is ambiguous, verify.
                write_private(args.output,receipt)
                result={"status":"APPLIED",**summary(plan)}
            else:
                if not args.receipt:
                    fail("PRIVATE_RECEIPT_REQUIRED")
                receipt=read_private(args.receipt)
                if receipt.get("format")!=1 or receipt.get("plan_digest")!=approved or receipt.get("target")!=target or receipt.get("organization")!=org or receipt.get("actor")!=actor or receipt.get("before")!=plan["before"]:
                    fail("RECEIPT_BINDING_MISMATCH")
                current=snapshot_digest(rows)
                if args.mode=="verify":
                    state="COMMITTED" if current==receipt.get("after") else "NOT_APPLIED" if current==plan["before"] else "DRIFT_REQUIRES_REVIEW"
                    result={"status":state,"digest":approved}
                else:
                    if not args.output or current!=receipt.get("after"):
                        fail("ROLLBACK_STATE_CHANGED")
                    apply_mapping(conn,org,rows,plan["changes"],reverse=True)
                    after=snapshot(conn,org,actor)
                    if verify_mapping(rows,after,plan["changes"],reverse=True)!=plan["original_groups"]:
                        fail("ROLLBACK_GROUPS_MISMATCH")
                    write_private(args.output,{"format":1,"plan_digest":approved,"before":current,"after":snapshot_digest(after),"target":target,"organization":org,"actor":actor,"operation":"rollback"})
                    result={"status":"ROLLED_BACK_IDENTIFIERS","digest":approved}
    # No user data, DSN or private journal contents in output.
    print(json.dumps(result,sort_keys=True))
    if result["status"]=="DRIFT_REQUIRES_REVIEW":
        raise SystemExit(1)

if __name__=="__main__":
    try:
        main()
    except Exception:
        # Avoid leaking SQL, DSN, identifiers, or provider details in error logs.
        print("CRM_LEGACY_REPAIR=FAILED_OR_NOT_AUTHORIZED")
        raise SystemExit(1) from None
