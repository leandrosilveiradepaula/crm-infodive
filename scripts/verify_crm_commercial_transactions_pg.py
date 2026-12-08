"""Real PostgreSQL 16 contract tests. A disposable database, never a hosted target.
Auth fixture is deliberately minimal; the separate Supabase browser gate verifies
actual Auth/PostgREST. Every transactional function is the application SQL source.
"""
import concurrent.futures
from datetime import datetime
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import threading
import uuid
from urllib.parse import urlparse

import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb

DSN = os.environ.get("CRM_TRANSACTIONS_DSN", "")
u = urlparse(DSN)
if (os.environ.get("CRM_TRANSACTIONS_ISOLATED") != "true"
        or u.scheme != "postgresql" or u.hostname != "127.0.0.1"
        or u.port != 5432 or u.path != "/crm_transactions_test"
        or u.username != "crm_ci"):
    raise SystemExit("CRM_TRANSACTIONS_UNSAFE_TARGET")
ROOT = Path(__file__).resolve().parents[1]
shape = os.environ.get("CRM_TRANSACTIONS_SCHEMA_SHAPE", "synthetic")
if shape not in ("synthetic", "observed"):
    raise SystemExit("CRM_TRANSACTIONS_UNKNOWN_SHAPE")
sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
if os.environ.get("EXPECTED_SHA") != sha:
    raise SystemExit("CRM_TRANSACTIONS_SHA_MISMATCH")

def uid():
    return uuid.uuid4()

def connect():
    return psycopg.connect(DSN, autocommit=True, connect_timeout=5)

with connect() as c:
    if c.execute("SELECT count(*) FROM information_schema.tables WHERE table_schema='public'").fetchone()[0] != 0:
        raise SystemExit("CRM_TRANSACTIONS_DB_NOT_PRISTINE")
    c.execute("""
      CREATE ROLE anon NOLOGIN;
      CREATE ROLE authenticated NOLOGIN;
      CREATE ROLE service_role NOLOGIN BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS 'SELECT NULL::uuid';
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    """)
    for file in (
        "docs/ui/QA_SUPABASE_IDENTITY_BASELINE.sql",
        "docs/ui/QA_SUPABASE_COMMERCIAL_SCHEMA.sql",
        "test/e2e/local-qa/commercial-transaction-fixture.sql",
        "supabase/migrations/20261027123000_service_desk_crm_module.sql",
        "supabase/migrations/20261027145000_service_desk_private_attachments.sql",
    ):
        c.execute((ROOT / file).read_text(encoding="utf-8"))
    if shape == "observed":
        c.execute((ROOT / "test/e2e/local-qa/commercial-observed-shape.sql").read_text(encoding="utf-8"))
    # Real pre-cutover legacy repair proof, entirely inside a forced rollback
    # on the disposable database. The tool is not permitted after cutover.
    spec = importlib.util.spec_from_file_location("legacy_reconcile", ROOT / "scripts/crm-legacy-proposal-reconcile.py")
    legacy = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(legacy)
    with c.transaction(force_rollback=True):
        repair_org, repair_actor, repair_deal = uid(), uid(), uid()
        other_org, other_actor = uid(), uid()
        c.execute("INSERT INTO auth.users(id) VALUES(%s),(%s)", (repair_actor,other_actor))
        c.execute("INSERT INTO public.profiles(id,organization_id,role,status) VALUES(%s,%s,'admin','active'),(%s,%s,'admin','active')",
                  (repair_actor,repair_org,other_actor,other_org))
        c.execute("INSERT INTO public.deals(id,organization_id,title,company,owner_id,stage,billing_type,value) VALUES(%s,%s,'Repair fixture','Synthetic',%s,'negotiation','direct',20)",
                  (repair_deal,repair_org,repair_actor))
        issued,draft,foreign_proposal = uid(),uid(),uid()
        c.execute("""INSERT INTO public.proposals(id,organization_id,deal_id,title,number,version,status,total,content_json,sent_at)
           VALUES(%s,%s,%s,'Issued fixture','PROP-2026-0001',1,'sent',100,'{}',now()),
                 (%s,%s,%s,'Draft fixture','PROP-2026-0001',1,'draft',200,'{"synthetic":true}',NULL),
                 (%s,%s,NULL,'Foreign fixture','PROP-2026-0001',1,'draft',300,'{}',NULL)""",
           (issued,repair_org,repair_deal,draft,repair_org,repair_deal,foreign_proposal,other_org))
        before = legacy.snapshot(c,str(repair_org),str(repair_actor),locked=True)
        foreign_before = legacy.snapshot(c,str(other_org),str(other_actor))
        plan = legacy.make_plan(before,{"host":"127.0.0.1","database":"crm_transactions_test","port":"5432"},str(repair_org),str(repair_actor))
        assert legacy.summary(plan)["drafts"]==1 and plan["changes"][0]["id"]==str(draft), "repair preserves issued"
        assert plan["changes"][0]["new_number"]=="PROP-2026-0002" and plan["changes"][0]["new_version"]==2, "repair allocates new identifiers"
        legacy.apply_mapping(c,str(repair_org),before,plan["changes"])
        after = legacy.snapshot(c,str(repair_org),str(repair_actor))
        assert legacy.verify_mapping(before,after,plan["changes"])==[0,0], "repair removes duplicates without changing payload"
        assert legacy.snapshot(c,str(other_org),str(other_actor))==foreign_before, "repair preserves foreign tenant"
        assert not legacy.make_plan(after,plan["target"],str(repair_org),str(repair_actor))["changes"], "repair plan idempotent"
        legacy.apply_mapping(c,str(repair_org),after,plan["changes"],reverse=True)
        restored=legacy.snapshot(c,str(repair_org),str(repair_actor))
        assert legacy.verify_mapping(after,restored,plan["changes"],reverse=True)==[1,1], "repair reverses identifiers"
        c.execute("INSERT INTO public.documents(organization_id,entity_type,entity_id,category,file_path) VALUES(%s,'proposal',%s,'outro','synthetic-review')",(repair_org,draft))
        protected=legacy.snapshot(c,str(repair_org),str(repair_actor))
        try:
            legacy.make_plan(protected,plan["target"],str(repair_org),str(repair_actor))
        except ValueError as exc:
            assert str(exc)=="DRAFT_HISTORY_PROTECTED", "protected document blocks repair"
        else:
            raise AssertionError("repair ignored document history")
    print("CRM_LEGACY_REPAIR_ISOLATED=PASS: apply, invariants, foreign scope, replay, rollback, protected history")
    c.execute((ROOT / "supabase/migrations/20261129171349_crm_commercial_transactions.sql").read_text(encoding="utf-8"))
    postgres_major = c.info.server_version // 10000

ORG, OTHER = uid(), uid()
ADMIN, SELLER, SUPPORT, FOREIGN = uid(), uid(), uid(), uid()
with connect() as c:
    for actor, org, role in ((ADMIN, ORG, "admin"), (SELLER, ORG, "vendedor"),
                             (SUPPORT, ORG, "support"), (FOREIGN, OTHER, "admin")):
        c.execute("INSERT INTO auth.users(id) VALUES(%s)", (actor,))
        # Stale roles[] must never confer privilege.
        c.execute("INSERT INTO public.profiles(id,organization_id,role,status,roles) VALUES(%s,%s,%s,'active',ARRAY['admin'])",
                  (actor,org,role))

passed = []
def check(condition, name):
    if not condition:
        raise AssertionError(name)
    passed.append(name)

def query(statement, params=()):
    with connect() as c:
        return c.execute(statement, params).fetchone()

def mutate(statement, params=()):
    with connect() as c:
        c.execute(statement, params)

def rpc(name, *args, role="service_role"):
    with connect() as c:
        c.execute(sql.SQL("SET ROLE {}").format(sql.Identifier(role)))
        stmt = sql.SQL("SELECT public.{}({})").format(sql.Identifier(name),
            sql.SQL(",").join(sql.Placeholder() for _ in args))
        return c.execute(stmt, args).fetchone()[0]

def denied(name, *args, role="service_role", code=None):
    try:
        rpc(name,*args,role=role)
    except psycopg.Error as e:
        if code is not None and e.sqlstate != code:
            raise AssertionError("wrong SQLSTATE in rejection: "+name+":"+str(e.sqlstate)) from None
        return True
    return False

def race(*calls):
    barrier = threading.Barrier(len(calls))
    def run(fn):
        barrier.wait(timeout=10)
        try:
            return ("ok", fn())
        except psycopg.Error as e:
            return ("error", e.sqlstate)
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(calls)) as pool:
        return list(pool.map(run, calls))

def lead(cnpj, org=ORG, value=750):
    key = uid()
    if shape == "observed":
        mutate("INSERT INTO public.leads(id,organization_id,company,contact_name,email,phone,interest,status) VALUES(%s,%s,'Synthetic company','Synthetic contact','qa@example.invalid','51999999999','Product','Novo')", (key,org))
    else:
        mutate("INSERT INTO public.leads(id,organization_id,company,contact_name,email,phone,interest,status,value) VALUES(%s,%s,'Synthetic company','Synthetic contact','qa@example.invalid','51999999999','Product','Novo',%s)", (key,org,value))
    return key, Jsonb({"cnpj":cnpj})

def make_deal(owner=SELLER, org=ORG, products=True, stage="negotiation"):
    key, evidence = uid(), uid()
    mutate("INSERT INTO public.deals(id,organization_id,title,company,owner_id,stage,billing_type,value) VALUES(%s,%s,'Synthetic deal','Synthetic company',%s,%s,'direct',20)", (key,org,owner,stage))
    mutate("INSERT INTO public.documents(id,organization_id,entity_type,entity_id,category,file_path) VALUES(%s,%s,'deal',%s,'ordem_compra','synthetic-evidence')",(evidence,org,key))
    if products:
        mutate("INSERT INTO public.deal_products(organization_id,deal_id,name,sku,quantity,unit_price,cost,margin) VALUES(%s,%s,'Synthetic product','QA',2,10,5,50)", (org,key))
    return key,evidence

def counts():
    return query("""SELECT (SELECT count(*) FROM public.accounts),
        (SELECT count(*) FROM public.account_contacts),(SELECT count(*) FROM public.deals),
        (SELECT count(*) FROM public.sales_orders),(SELECT count(*) FROM public.sales_order_items),
        (SELECT count(*) FROM public.sales_order_installments),(SELECT count(*) FROM crm_internal.commercial_transaction_receipts)""")

def inject(table, event, predicate, schema="public"):
    # Controlled synthetic failure AFTER earlier writes in the same transaction.
    mutate(sql.SQL("CREATE FUNCTION public.qa_transaction_failure() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''QA_INJECTED_FAILURE''; END;'"))
    mutate(sql.SQL("CREATE TRIGGER qa_transaction_failure BEFORE {} ON {}.{} FOR EACH ROW WHEN ({}) EXECUTE FUNCTION public.qa_transaction_failure()").format(
        sql.SQL(event),sql.Identifier(schema),sql.Identifier(table),predicate))

def uninject(table, schema="public"):
    mutate(sql.SQL("DROP TRIGGER qa_transaction_failure ON {}.{}").format(sql.Identifier(schema),sql.Identifier(table)))
    mutate("DROP FUNCTION public.qa_transaction_failure()")

def exact_injected_failure(name, *args):
    try:
        rpc(name, *args)
    except psycopg.Error as e:
        return e.sqlstate == "P0001" and e.diag.message_primary == "QA_INJECTED_FAILURE"
    return False

rpc_names = {
 "crm_convert_lead_atomic": "uuid,uuid,uuid,jsonb",
 "crm_close_deal_atomic": "uuid,uuid,uuid,uuid",
 "crm_create_order_atomic": "uuid,uuid,uuid,jsonb,jsonb",
 "crm_link_invoice_atomic": "uuid,uuid,uuid,text,text,text,jsonb",
 "crm_apply_goals_atomic": "uuid,uuid,uuid,jsonb",
 "crm_duplicate_deal_atomic": "uuid,uuid,uuid",
 "crm_mutate_deal_products": "uuid,uuid,uuid,text,jsonb",
 "crm_update_sales_state": "uuid,uuid,uuid,text,jsonb",
 "crm_commission_snapshot": "uuid,uuid,uuid",
 "crm_commit_commission": "uuid,uuid,uuid,text,text,numeric",
 "crm_delete_draft_order": "uuid,uuid,uuid",
 "crm_delete_draft_proposal": "uuid,uuid,uuid",
 "crm_detach_document_atomic": "uuid,uuid,uuid",
 "crm_ack_document_cleanup": "uuid,uuid,uuid,text",
 "crm_update_deal_atomic": "uuid,uuid,uuid,jsonb",
 "crm_delete_empty_record": "uuid,uuid,text,uuid",
 "crm_save_personal_scenario": "uuid,uuid,jsonb",
 "crm_attach_document": "uuid,uuid,text,uuid,jsonb",
 "crm_reserve_storage_upload": "uuid,uuid,text,uuid,text",
 "crm_abandon_storage_upload": "uuid,uuid,uuid",
 "crm_storage_maintenance_snapshot": "uuid,uuid,integer",
 "crm_orphan_cleanup": "uuid,uuid,uuid,boolean,text",
 "crm_archive_user_atomic": "uuid,uuid,uuid,uuid",
 "crm_resolve_contact_suggestion": "uuid,uuid,uuid,text,uuid,jsonb",
 "crm_deal_analysis_snapshot": "uuid,uuid,uuid",
 "crm_commit_deal_analysis": "uuid,uuid,uuid,text,jsonb",
 "crm_create_proposal_draft": "uuid,uuid,uuid,boolean,jsonb",
 "crm_update_proposal_lifecycle": "uuid,uuid,uuid,jsonb",
 "get_proposal_by_public_token": "text",
 "sign_proposal": "text,text,text,text,text,text,text,text,text",
 "crm_save_account_atomic": "uuid,uuid,text,uuid,jsonb,jsonb,jsonb",
 "crm_mutate_contact_atomic": "uuid,uuid,text,uuid,jsonb",
 "crm_read_contracts": "uuid,uuid,uuid",
 "crm_mutate_contract_atomic": "uuid,uuid,text,uuid,text,jsonb",
 "crm_read_automations": "uuid,uuid,uuid",
 "crm_mutate_automation": "uuid,uuid,text,uuid,text,jsonb",
 "crm_plan_scheduled_automations": "uuid,uuid,integer",
 "crm_execute_scheduled_automation": "uuid,uuid,uuid,uuid,date,text",
 "crm_ingest_mail_senders": "uuid,uuid,jsonb",
 "crm_manage_integration_registration": "uuid,uuid,text,text,uuid,jsonb",
 "crm_sd_workspace_v2": "uuid,uuid",
 "crm_sd_plan_escalations": "uuid,uuid,uuid,integer",
 "crm_sd_execute_escalation": "uuid,uuid,uuid,uuid,text,timestamp with time zone",
 "crm_sd_acknowledge_escalation": "uuid,uuid,uuid,uuid",
 "crm_sd_account_context_v2": "uuid,uuid,uuid",
 "crm_sd_ticket_detail_v2": "uuid,uuid,uuid",
 "crm_sd_assign_ticket_v2": "uuid,uuid,uuid,uuid,uuid",
 "crm_reporting_snapshot": "uuid,uuid,boolean",
 "crm_activity_recommendations": "uuid,uuid,uuid,boolean",
 "crm_resolve_activity_recommendation": "uuid,uuid,uuid,text",
 "crm_proposal_ai_context": "uuid,uuid,uuid",
 "crm_activity_recommendations": "uuid,uuid,uuid,boolean",
 "crm_resolve_activity_recommendation": "uuid,uuid,uuid,text",
}
for name, sig in rpc_names.items():
    full="public."+name+"("+sig+")"
    check(query("SELECT NOT has_function_privilege('anon',%s,'EXECUTE') AND NOT has_function_privilege('authenticated',%s,'EXECUTE') AND has_function_privilege('service_role',%s,'EXECUTE')", (full,full,full))[0], "acl:"+name)
    check(query("SELECT NOT prosecdef FROM pg_proc WHERE oid=%s::regprocedure",(full,))[0], "invoker:"+name)
check(query("SELECT relrowsecurity FROM pg_class WHERE oid='crm_internal.commercial_transaction_receipts'::regclass")[0],"receipt RLS")
check(query("SELECT NOT has_table_privilege('authenticated','crm_internal.commercial_transaction_receipts','SELECT') AND NOT has_table_privilege('anon','crm_internal.commercial_transaction_receipts','INSERT')")[0],"receipt inaccessible")

# Lead: exact persisted value, linked records and status, same-intent replay,
# competing lead for same CNPJ, cross-org and unauthorized role, rollback.
l, details=lead("11111111000111")
before=counts()
check(denied("crm_convert_lead_atomic",ORG,SELLER,l,details,role="authenticated",code="42501"),"client cannot execute lead RPC")
check(denied("crm_convert_lead_atomic",ORG,SUPPORT,l,details,code="42501"),"support with stale admin roles denied")
check(denied("crm_convert_lead_atomic",OTHER,FOREIGN,l,details,code="42501"),"foreign lead denied")
check(denied("crm_convert_lead_atomic",ORG,SELLER,l,Jsonb({"cnpj":"11111111000111","value":10000})),"forged amount denied")
check(counts()==before,"lead denials no writes")
lead_before=query("SELECT to_jsonb(l) FROM public.leads l WHERE id=%s",(l,))[0]
for schema,table,event in (
    ("public","accounts","INSERT"), ("public","account_contacts","INSERT"),
    ("public","deals","INSERT"), ("public","leads","UPDATE"),
    ("crm_internal","commercial_transaction_receipts","INSERT"),
):
    inject(table,event,sql.SQL("true"),schema)
    try:
        check(exact_injected_failure("crm_convert_lead_atomic",ORG,SELLER,l,details),"lead failpoint reached: "+table)
        check(counts()==before and query("SELECT to_jsonb(l) FROM public.leads l WHERE id=%s",(l,))[0]==lead_before,"lead complete rollback: "+table)
    finally:
        uninject(table,schema)
r=race(lambda:rpc("crm_convert_lead_atomic",ORG,SELLER,l,details),lambda:rpc("crm_convert_lead_atomic",ORG,SELLER,l,details))
check(all(x[0]=="ok" for x in r),"same lead concurrent replay succeeds")
a,b=r[0][1],r[1][1]
check({a["replayed"],b["replayed"]}=={True,False} and a["deal_id"]==b["deal_id"] and a["account_id"]==b["account_id"],"same lead one durable receipt")
check(query("SELECT d.value,d.stage,l.status FROM public.deals d CROSS JOIN public.leads l WHERE d.id=%s AND l.id=%s",(a["deal_id"],l))==((0 if shape=="observed" else 750),"qualification","Convertido"),"lead persisted value and final stage")
check(query("SELECT count(*) FROM public.account_contacts WHERE id=%s AND account_id=%s AND organization_id=%s",(a["contact_id"],a["account_id"],ORG))[0]==1,"lead linked contact")
l1,d1=lead("22222222000122"); l2,d2=lead("22222222000122")
r=race(lambda:rpc("crm_convert_lead_atomic",ORG,SELLER,l1,d1),lambda:rpc("crm_convert_lead_atomic",ORG,SELLER,l2,d2))
check(sorted(x[0] for x in r)==["error","ok"],"distinct leads same CNPJ serialize")
check(query("SELECT count(*) FROM public.accounts WHERE organization_id=%s AND cnpj='22.222.222/0001-22'",(ORG,))[0]==1,"CNPJ no duplicate cooperating conversions")
missing,md=lead("33333333000133",value=None)
z=rpc("crm_convert_lead_atomic",ORG,SELLER,missing,md)
check(query("SELECT value FROM public.deals WHERE id=%s",(z["deal_id"],))[0]==0,"missing lead value is zero")

# Close: two distributor groups. Fail after the first order's item is inserted.
deal,evidence=make_deal()
dist=uid()
mutate("INSERT INTO public.accounts(id,organization_id,name) VALUES(%s,%s,'Synthetic distributor')",(dist,ORG))
mutate("INSERT INTO public.deal_products(organization_id,deal_id,name,sku,quantity,unit_price,distributor_id,cost,margin) VALUES(%s,%s,'Failure item','SECOND',3,15,%s,5,50)",(ORG,deal,dist))
before=counts()
check(denied("crm_close_deal_atomic",ORG,SUPPORT,deal,evidence,code="42501"),"support closing denied")
check(denied("crm_close_deal_atomic",OTHER,FOREIGN,deal,evidence,code="42501"),"foreign deal denied")
check(denied("crm_close_deal_atomic",ORG,SELLER,deal,uid()),"missing exact evidence denied")
check(counts()==before,"close denials no writes")
inject("sales_order_items","INSERT",sql.SQL("NEW.product_name = 'Failure item'"))
try:
    check(denied("crm_close_deal_atomic",ORG,SELLER,deal,evidence),"injected second order item failure")
    check(counts()==before and query("SELECT stage FROM public.deals WHERE id=%s",(deal,))[0]=="negotiation","all orders/items and stage rollback")
finally:
    uninject("sales_order_items")
r=race(lambda:rpc("crm_close_deal_atomic",ORG,SELLER,deal,evidence),lambda:rpc("crm_close_deal_atomic",ORG,SELLER,deal,evidence))
check(all(x[0]=="ok" for x in r),"same deal concurrent replay")
a,b=r[0][1],r[1][1]
check({a["replayed"],b["replayed"]}=={True,False} and {x["id"] for x in a["orders"]}=={x["id"] for x in b["orders"]} and a["won_at"]==b["won_at"],"same deal one receipt and immutable timestamp")
check(query("SELECT count(*),sum(total_value) FROM public.sales_orders WHERE organization_id=%s AND deal_id=%s",(ORG,deal))==(2,65),"two groups and original total")
check(query("SELECT count(*) FROM public.sales_order_items i JOIN public.sales_orders o ON o.id=i.sales_order_id WHERE o.deal_id=%s",(deal,))[0]==2,"all order items persisted")
check(query("SELECT stage,probability,won_at IS NOT NULL FROM public.deals WHERE id=%s",(deal,))==("won",100,True),"closure stage and orders committed together")
empty,ev=make_deal(products=False)
check(denied("crm_close_deal_atomic",ORG,SELLER,empty,ev),"empty deal denied")
foreign_owner,ev=make_deal(owner=ADMIN)
check(denied("crm_close_deal_atomic",ORG,SELLER,foreign_owner,ev,code="42501"),"seller cannot close another owner")
invalid,ev=make_deal()
mutate("UPDATE public.deal_products SET unit_price=-1 WHERE deal_id=%s",(invalid,))
check(denied("crm_close_deal_atomic",ORG,SELLER,invalid,ev),"negative price denied")
mutate("UPDATE public.deal_products SET unit_price=10,organization_id=%s WHERE deal_id=%s",(OTHER,invalid))
check(denied("crm_close_deal_atomic",ORG,SELLER,invalid,ev),"foreign product denied")

# Manual order: a retry key represents a specific intent, not a universal
# deduplication heuristic. Verify atomic item insert and exact request replay.
manual,_=make_deal()
request=uid()
payload={"deal_id":str(manual),"total_value":20,"billing_entity":"infodive"}
items=[{"product_name":"Manual item","quantity":2,"unit_price":10,"cost":4}]
before=counts()
inject("sales_order_items","INSERT",sql.SQL("NEW.product_name='Manual item'"))
try:
    check(denied("crm_create_order_atomic",ORG,SELLER,request,Jsonb(payload),Jsonb(items)),"manual order injected failure")
    check(counts()==before,"manual order rollback")
finally:
    uninject("sales_order_items")
check(denied("crm_create_order_atomic",ORG,SELLER,request,Jsonb({**payload,"total_value":999}),Jsonb(items)),"manual order amount mismatch")
r=race(lambda:rpc("crm_create_order_atomic",ORG,SELLER,request,Jsonb(payload),Jsonb(items)),lambda:rpc("crm_create_order_atomic",ORG,SELLER,request,Jsonb(payload),Jsonb(items)))
check(all(x[0]=="ok" for x in r) and r[0][1]["id"]==r[1][1]["id"],"manual request replay")
order=uuid.UUID(r[0][1]["id"])
check(query("SELECT count(*) FROM public.sales_orders WHERE deal_id=%s",(manual,))[0]==1,"manual one order")
check(denied("crm_create_order_atomic",ORG,SELLER,request,Jsonb({**payload,"total_value":30}),Jsonb([{"product_name":"Other","quantity":3,"unit_price":10}])),"same request different payload denied")

# Invoice: installments first, forced failure on the order update then a race
# with two distinct uploaded object names. Storage itself is outside this test.
path=lambda: str(ORG)+"/invoices/"+str(order)+"_"+str(uid())+".xml"
p1,p2=path(),path()
for p in (p1,p2):
    check(rpc("crm_reserve_storage_upload",ORG,SELLER,"invoice",order,p)["success"],"invoice reserved before upload")
inst=Jsonb([{"dueDate":"2027-01-15","amount":10},{"dueDate":"2027-02-15","amount":10}])
before=counts()
inject("sales_orders","UPDATE",sql.SQL("NEW.invoice_url IS NOT NULL"))
try:
    check(denied("crm_link_invoice_atomic",ORG,SELLER,order,"pedido_gerado",p1,"123",inst),"invoice forced order update failure")
    check(counts()==before and query("SELECT invoice_url,status FROM public.sales_orders WHERE id=%s",(order,))==(None,"pedido_gerado"),"invoice and installments rollback")
finally:
    uninject("sales_orders")
check(denied("crm_link_invoice_atomic",ORG,SELLER,order,"entregue",p1,"123",inst),"stale status denied")
check(denied("crm_link_invoice_atomic",ORG,SELLER,order,"pedido_gerado",p1,"123",Jsonb([{"dueDate":"2027-01-15","amount":-10}])),"invalid installments denied")
r=race(lambda:rpc("crm_link_invoice_atomic",ORG,SELLER,order,"pedido_gerado",p1,"123",inst),lambda:rpc("crm_link_invoice_atomic",ORG,SELLER,order,"pedido_gerado",p2,"124",inst))
check(sorted(x[0] for x in r)==["error","ok"],"concurrent invoice links only one")
linked,number,status=query("SELECT invoice_url,tax_invoice_number,status FROM public.sales_orders WHERE id=%s",(order,))
check(linked in (p1,p2) and status=="nf_emitida","invoice final state")
check(query("SELECT count(*),sum(amount) FROM public.sales_order_installments WHERE sales_order_id=%s",(order,))==(2,20),"installments once")
check(rpc("crm_link_invoice_atomic",ORG,SELLER,order,"pedido_gerado",linked,number,inst)["replayed"],"same invoice object replay")
check(query("SELECT count(*) FROM public.sales_order_installments WHERE sales_order_id=%s",(order,))[0]==2,"invoice replay no duplicate")

# Goal distribution: one SQL statement, real rollback on one of several profiles.
scenario=uid()
if shape=="observed":
    mutate("INSERT INTO public.scenarios(id,user_id,name,revenue_goal,quarterly_percentages) VALUES(%s,%s,'Synthetic scenario',900,%s)",(scenario,ADMIN,Jsonb({"q1":10,"q2":20,"q3":30,"q4":40})))
else:
    mutate("INSERT INTO public.scenarios(id,organization_id,user_id,name,revenue_goal,quarterly_percentages) VALUES(%s,%s,%s,'Synthetic scenario',900,%s)",(scenario,ORG,ADMIN,Jsonb({"q1":10,"q2":20,"q3":30,"q4":40})))
baseline=query("SELECT sum(monthly_goal),sum(yearly_goal) FROM public.profiles WHERE organization_id=%s",(ORG,))
check(denied("crm_apply_goals_atomic",ORG,SELLER,scenario,None,code="42501"),"seller cannot distribute goals")
check(denied("crm_apply_goals_atomic",OTHER,FOREIGN,scenario,None,code="42501"),"foreign scenario denied")
check(denied("crm_apply_goals_atomic",ORG,ADMIN,scenario,Jsonb([{"user_id":str(ADMIN),"weight":100}])),"invalid recipient set denied")
inject("profiles","UPDATE",sql.SQL("NEW.id={}").format(sql.Literal(SUPPORT)))
try:
    check(denied("crm_apply_goals_atomic",ORG,ADMIN,scenario,None),"goal injected profile failure")
    check(query("SELECT sum(monthly_goal),sum(yearly_goal) FROM public.profiles WHERE organization_id=%s",(ORG,))==baseline,"goal distribution rollback")
finally:
    uninject("profiles")
weights=Jsonb([{"user_id":str(ADMIN),"weight":40},{"user_id":str(SELLER),"weight":60},{"user_id":str(SUPPORT),"weight":0}])
check(rpc("crm_apply_goals_atomic",ORG,ADMIN,scenario,weights)["updated"]==3,"goal recipients all persisted")
check(query("SELECT sum(monthly_goal),sum(yearly_goal) FROM public.profiles WHERE organization_id=%s",(ORG,))==(900,10800),"goal totals preserve formula")
check(query("SELECT monthly_goal,quarterly_goals->>'q4' FROM public.profiles WHERE id=%s",(SELLER,))[0]==540,"weighted individual goal")
check(query("SELECT monthly_goal,yearly_goal FROM public.profiles WHERE id=%s",(FOREIGN,))==(0,0),"foreign goals unchanged")

# Duplicate: historical financial and stage state never copied. Parent links
# must point to the NEW product IDs, and a failed child copy rolls everything back.
source,_=make_deal(stage="won")
mutate("UPDATE public.deals SET won_at=now(),probability=100,commission_status='paid',commission_paid_at=now(),commission_value_final=22 WHERE id=%s",(source,))
parent=query("SELECT id FROM public.deal_products WHERE deal_id=%s",(source,))[0]
child=uid()
mutate("INSERT INTO public.deal_products(id,organization_id,deal_id,parent_id,name,sku,quantity,unit_price,cost,margin,is_usd,exchange_rate,present_in_usd) VALUES(%s,%s,%s,%s,'Copy child','CHILD',1,5,2,30,true,NULL,false)",(child,ORG,source,parent))
before=counts()
products_before=query("SELECT count(*) FROM public.deal_products")[0]
check(denied("crm_duplicate_deal_atomic",ORG,SUPPORT,source,code="42501"),"duplicate unsupported role denied")
check(denied("crm_duplicate_deal_atomic",OTHER,FOREIGN,source,code="42501"),"duplicate cross tenant denied")
check(denied("crm_duplicate_deal_atomic",ORG,SELLER,foreign_owner,code="42501"),"duplicate foreign owner denied")
inject("deal_products","INSERT",sql.SQL("NEW.name='Copy child'"))
try:
    check(denied("crm_duplicate_deal_atomic",ORG,SELLER,source),"duplicate injected child failure")
    check(counts()==before and query("SELECT count(*) FROM public.deal_products")[0]==products_before,"duplicate entire copy rollback")
finally:
    uninject("deal_products")
copy=rpc("crm_duplicate_deal_atomic",ORG,SELLER,source)
new=uuid.UUID(copy["deal"]["id"])
check(copy["products"]==2 and new!=source,"duplicate all products")
check(query("SELECT stage,probability,won_at,lost_at,commission_status,commission_paid_at,commission_value_final,owner_id FROM public.deals WHERE id=%s",(new,))==("qualification",20,None,None,"pending",None,None,SELLER),"duplicate resets closed and settled state")
check(query("SELECT count(*) FROM public.deal_products c JOIN public.deal_products p ON c.parent_id=p.id WHERE c.deal_id=%s AND p.deal_id=%s AND c.id<>%s AND p.id<>%s",(new,new,child,parent))[0]==1,"duplicate hierarchy remapped")
check(query("SELECT exchange_rate,present_in_usd FROM public.deal_products WHERE deal_id=%s AND sku='CHILD'",(new,))==(None,False),"duplicate null-safe currency")
check(query("SELECT count(*) FROM public.documents WHERE entity_id=%s",(new,))[0]==0 and query("SELECT count(*) FROM public.sales_orders WHERE deal_id=%s",(new,))[0]==0,"duplicate no historical orders or documents")

# Product mutation: authorization and complete batch rollback, including IDs
# that refer to another deal even within the same tenant.
pdeal,_=make_deal()
pid=query("SELECT id FROM public.deal_products WHERE deal_id=%s",(pdeal,))[0]
other_deal,_=make_deal(owner=ADMIN)
other_item=query("SELECT id FROM public.deal_products WHERE deal_id=%s",(other_deal,))[0]
foreign_catalog=uid()
mutate("INSERT INTO public.products(id,organization_id,name) VALUES(%s,%s,'Foreign catalog')",(foreign_catalog,OTHER))
def product_rpc(mode, payload, deal_id=None, actor=SELLER, org=ORG):
    return rpc("crm_mutate_deal_products",org,actor,deal_id,mode,Jsonb(payload))
def product_denied(mode,payload,deal_id=None,actor=SELLER,org=ORG,code=None):
    return denied("crm_mutate_deal_products",org,actor,deal_id,mode,Jsonb(payload),code=code)
orig=query("SELECT name,unit_price,quantity,display_order FROM public.deal_products WHERE id=%s",(pid,))
check(product_denied("update",[{"id":str(pid),"organization_id":str(OTHER)}]),"product rejects immutable organization")
check(product_denied("update",[{"id":str(pid),"deal_id":str(other_deal)}]),"product rejects immutable deal")
check(product_denied("update",[{"id":str(other_item),"name":"Forbidden"}],code="42501"),"seller cannot edit another owner")
check(product_denied("delete",[{"id":str(other_item)}],code="42501"),"seller cannot delete another owner item")
check(product_denied("reorder",[{"id":str(pid),"display_order":11},{"id":str(other_item),"display_order":12}],code="42501"),"mixed deal reorder denied")
check(product_denied("delete",[{"id":str(pid)},{"id":str(other_item)}],code="42501"),"mixed deal delete denied")
check(query("SELECT name,unit_price,quantity,display_order FROM public.deal_products WHERE id=%s",(pid,))==orig,"denied product operations no changes")
check(product_denied("update",[{"id":str(pid),"parent_id":str(other_item)}]),"foreign parent denied")
check(product_denied("update",[{"id":str(pid),"parent_id":str(pid)}]),"self parent denied")
check(product_denied("update",[{"id":str(pid),"quantity":-1}]),"negative quantity denied")
check(product_denied("add",[{"name":"Foreign catalog","product_id":str(foreign_catalog),"quantity":1,"unit_price":10}],pdeal),"foreign catalog denied")
check(product_denied("add",[{"name":"No permission","quantity":1,"unit_price":10}],other_deal,code="42501"),"unowned deal add denied")
check(product_denied("update",[{"id":str(parent),"name":"After sale"}]),"sold deal product frozen")
check(product_denied("update",[{"id":str(pid),"unit_price":99}],actor=SUPPORT,code="42501"),"stale admin array cannot edit products")
base_count=query("SELECT count(*) FROM public.deal_products WHERE deal_id=%s",(pdeal,))[0]
check(product_denied("add",[{"name":"Valid first","quantity":1,"unit_price":10},{"name":"Bad second","quantity":0,"unit_price":20}],pdeal),"batch add second invalid")
check(query("SELECT count(*) FROM public.deal_products WHERE deal_id=%s",(pdeal,))[0]==base_count,"batch add rollback")
added=product_rpc("add",[{"name":"New child","quantity":1,"unit_price":12,"parent_id":str(pid),"is_usd":True,"exchange_rate":None,"present_in_usd":True}],pdeal)
new_child=uuid.UUID(added["items"][0]["id"])
check(added["processed"]==1 and query("SELECT parent_id,present_in_usd,exchange_rate FROM public.deal_products WHERE id=%s",(new_child,))==(pid,False,None),"add persists valid parent and no invented rate")
check(product_denied("update",[{"id":str(pid),"parent_id":str(new_child)}]),"multi level cycle denied")
changed=product_rpc("update",[{"id":str(new_child),"exchange_rate":5.25,"present_in_usd":True}])
check(changed["items"][0]["present_in_usd"] is True,"valid actual exchange rate enables currency presentation")
product_rpc("update",[{"id":str(new_child),"exchange_rate":None}])
check(query("SELECT exchange_rate,present_in_usd FROM public.deal_products WHERE id=%s",(new_child,))==(None,False),"cleared rate disables USD without fallback")
before_orders=query("SELECT array_agg(display_order ORDER BY id) FROM public.deal_products WHERE deal_id=%s",(pdeal,))[0]
inject("deal_products","UPDATE",sql.SQL("NEW.id={}").format(sql.Literal(new_child)))
try:
    check(product_denied("reorder",[{"id":str(pid),"display_order":1},{"id":str(new_child),"display_order":2}]),"reorder injected second failure")
    check(query("SELECT array_agg(display_order ORDER BY id) FROM public.deal_products WHERE deal_id=%s",(pdeal,))[0]==before_orders,"reorder batch rollback")
finally:
    uninject("deal_products")
check(product_rpc("reorder",[{"id":str(pid),"display_order":1},{"id":str(new_child),"display_order":2}])["processed"]==2,"reorder all rows")
check(query("SELECT display_order FROM public.deal_products WHERE id=%s",(new_child,))[0]==2,"reorder persisted")
check(product_rpc("delete",[{"id":str(new_child)}])["processed"]==1 and query("SELECT count(*) FROM public.deal_products WHERE id=%s",(new_child,))[0]==0,"owned delete persisted")

# Sales state: owner and tenant checks also apply to children; no arbitrary
# financial fields or fabricated timestamps can enter through these RPCs.
sale_admin,_=make_deal(owner=ADMIN)
admin_order=uid()
mutate("INSERT INTO public.sales_orders(id,organization_id,deal_id,status,total_value) VALUES(%s,%s,%s,'pedido_gerado',100)",(admin_order,ORG,sale_admin))
admin_installment=uid()
mutate("INSERT INTO public.sales_order_installments(id,organization_id,sales_order_id,amount,due_date,status) VALUES(%s,%s,%s,100,'2027-01-15','pending')",(admin_installment,ORG,admin_order))
def state_denied(actor,id,kind,updates,org=ORG,code=None):
    return denied("crm_update_sales_state",org,actor,id,kind,Jsonb(updates),code=code)
check(state_denied(SELLER,admin_order,"order",{"status":"entregue"},code="42501"),"seller cannot mutate another owner's order")
check(state_denied(SELLER,admin_installment,"installment",{"status":"paid"},code="42501"),"seller cannot mutate another owner's installment")
check(state_denied(SUPPORT,order,"order",{"status":"entregue"},code="42501"),"support cannot mutate sales status")
check(state_denied(FOREIGN,order,"order",{"status":"entregue"},org=OTHER,code="42501"),"foreign order status denied")
check(state_denied(SELLER,order,"order",{"total_value":0}),"order amount immutable")
check(state_denied(SELLER,order,"order",{"status":"fake"}),"invalid order status denied")
old=query("SELECT total_value,billed_at FROM public.sales_orders WHERE id=%s",(order,))
saved=rpc("crm_update_sales_state",ORG,SELLER,order,"order",Jsonb({"status":"entregue","billed_at":"2001-01-01T00:00:00Z","delivered_at":"2001-01-01T00:00:00Z"}))
check(saved["status"]=="entregue" and query("SELECT total_value,billed_at FROM public.sales_orders WHERE id=%s",(order,))==old,"order total and original billing timestamp unchanged")
check(query("SELECT delivered_at>now()-interval '1 minute' FROM public.sales_orders WHERE id=%s",(order,))[0],"delivery uses actual server time")
installment=query("SELECT id FROM public.sales_order_installments WHERE sales_order_id=%s LIMIT 1",(order,))[0]
check(state_denied(SELLER,installment,"installment",{"status":"paid","amount":1}),"installment amount immutable")
check(rpc("crm_update_sales_state",ORG,SELLER,installment,"installment",Jsonb({"status":"paid"}))["status"]=="paid","owned installment update")
check(rpc("crm_update_sales_state",ORG,ADMIN,admin_installment,"installment",Jsonb({"status":"paid"}))["status"]=="paid","admin scoped installment update")
check(query("SELECT amount FROM public.sales_order_installments WHERE id=%s",(admin_installment,))[0]==100,"installment amount preserved")


# Commission snapshot and commit are tested against real PostgreSQL, with
# service-only access, stale input rejection, exact zero and private history.
commission_deal,_=make_deal(stage="won")
mutate("UPDATE public.deals SET commission_deduction=21 WHERE id=%s",(commission_deal,))
check(denied("crm_commission_snapshot",ORG,SELLER,commission_deal,code="42501"),"seller commission settlement denied")
check(denied("crm_commission_snapshot",OTHER,FOREIGN,commission_deal,code="42501"),"foreign commission denied")
snap=rpc("crm_commission_snapshot",ORG,ADMIN,commission_deal)
check(snap["status"]=="pending" and len(snap["deal"]["deal_products"])==1,"authoritative commission snapshot")
mutate("UPDATE public.profiles SET commission_rules=%s WHERE id=%s",(Jsonb({"hardware":{"base":8,"new":10}}),SELLER))
check(denied("crm_commit_commission",ORG,ADMIN,commission_deal,snap["token"],"paid",0),"stale commission rule snapshot rejected")
check(query("SELECT commission_status,commission_value_final FROM public.deals WHERE id=%s",(commission_deal,))==("pending",None),"stale settlement no writes")
snap=rpc("crm_commission_snapshot",ORG,ADMIN,commission_deal)
check(denied("crm_commit_commission",ORG,ADMIN,commission_deal,snap["token"],"paid",None),"missing frozen value denied")
mutate("CREATE FUNCTION crm_internal.qa_fail_commission_event() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''QA_EVENT_FAILURE''; END;'")
mutate("CREATE TRIGGER qa_fail_event BEFORE INSERT ON crm_internal.commission_events FOR EACH ROW EXECUTE FUNCTION crm_internal.qa_fail_commission_event()")
try:
    check(denied("crm_commit_commission",ORG,ADMIN,commission_deal,snap["token"],"paid",0),"injected commission event failure")
    check(query("SELECT commission_status,commission_value_final FROM public.deals WHERE id=%s",(commission_deal,))==("pending",None),"commission event and settlement rollback")
finally:
    mutate("DROP TRIGGER qa_fail_event ON crm_internal.commission_events")
    mutate("DROP FUNCTION crm_internal.qa_fail_commission_event()")
r=race(lambda:rpc("crm_commit_commission",ORG,ADMIN,commission_deal,snap["token"],"paid",0),
       lambda:rpc("crm_commit_commission",ORG,ADMIN,commission_deal,snap["token"],"paid",0))
check(sorted(x[0] for x in r)==["error","ok"],"concurrent commission one transition")
check(query("SELECT commission_status,commission_value_final,commission_paid_at IS NOT NULL FROM public.deals WHERE id=%s",(commission_deal,))==("paid",0,True),"zero commission frozen")
check(query("SELECT count(*) FROM crm_internal.commission_events WHERE deal_id=%s",(commission_deal,))[0]==1,"one commission audit event")
snap=rpc("crm_commission_snapshot",ORG,ADMIN,commission_deal)
check(rpc("crm_commit_commission",ORG,ADMIN,commission_deal,snap["token"],"paid",999)["value"]==0,"replay preserves recorded commission")
check(query("SELECT count(*) FROM crm_internal.commission_events WHERE deal_id=%s",(commission_deal,))[0]==1,"replay no duplicate history")
check(rpc("crm_commit_commission",ORG,ADMIN,commission_deal,snap["token"],"pending",None)["status"]=="pending","explicit reversal")
check(query("SELECT previous_value,next_value FROM crm_internal.commission_events WHERE deal_id=%s AND to_status='pending'",(commission_deal,))==(0,None),"reversal retains previous value")
check(query("SELECT NOT has_table_privilege('authenticated','crm_internal.commission_events','SELECT')")[0],"commission history private")

# Orders: draft-only deletion with no financial trail.
draft_deal,_=make_deal()
draft_order=uid()
mutate("INSERT INTO public.sales_orders(id,organization_id,deal_id,status,total_value) VALUES(%s,%s,%s,'pedido_gerado',100)",(draft_order,ORG,draft_deal))
mutate("INSERT INTO public.sales_order_items(organization_id,sales_order_id,product_name,quantity,unit_price) VALUES(%s,%s,'Draft item',1,100)",(ORG,draft_order))
check(denied("crm_delete_draft_order",ORG,SELLER,draft_order,code="42501"),"seller order delete denied")
check(denied("crm_delete_draft_order",OTHER,FOREIGN,draft_order,code="42501"),"foreign order deletion denied")
check(denied("crm_delete_draft_order",ORG,ADMIN,order),"invoiced order protected")
check(denied("crm_delete_draft_order",ORG,ADMIN,admin_order),"order with installment protected")
check(rpc("crm_delete_draft_order",ORG,ADMIN,draft_order)["success"],"unbilled draft order deleted")
check(query("SELECT count(*) FROM public.sales_order_items WHERE sales_order_id=%s",(draft_order,))[0]==0,"draft order items removed together")
check(query("SELECT count(*) FROM public.sales_orders WHERE id IN (%s,%s)",(order,admin_order))[0]==2,"financial orders retained")

# Proposals: issued and signed history cannot be deleted even if status was reverted.
def test_proposal(deal_id,status,actor=SELLER):
    p=uid()
    mutate("INSERT INTO public.proposals(id,organization_id,deal_id,title,status,created_by) VALUES(%s,%s,%s,'Synthetic proposal',%s,%s)",(p,ORG,deal_id,status,actor))
    return p
draft=test_proposal(draft_deal,"draft")
sent=test_proposal(draft_deal,"sent")
signed_draft=test_proposal(draft_deal,"draft")
mutate("INSERT INTO public.proposal_signatures SELECT (jsonb_populate_record(NULL::public.proposal_signatures,%s)).*",(
    Jsonb({"id":str(uid()),"organization_id":str(ORG),"proposal_id":str(signed_draft),"signature_data":"synthetic",
    "signature_type":"draw","signer_name":"Synthetic","signer_email":"qa@example.invalid",
    "signed_at":"2026-11-29T12:00:00Z","created_at":"2026-11-29T12:00:00Z","is_valid":True}),))
unowned=test_proposal(foreign_owner,"draft",ADMIN)
check(denied("crm_delete_draft_proposal",ORG,SELLER,unowned,code="42501"),"unowned proposal delete denied")
check(denied("crm_delete_draft_proposal",ORG,SELLER,sent),"issued proposal protected")
check(denied("crm_delete_draft_proposal",ORG,SELLER,signed_draft),"signature protects reverted draft")
check(rpc("crm_delete_draft_proposal",ORG,SELLER,draft)["success"],"owned draft proposal removed")
check(query("SELECT count(*) FROM public.proposals WHERE id IN (%s,%s)",(sent,signed_draft))[0]==2,"issued and signed proposals retained")

# Durable metadata detach and cleanup acknowledgment, without claiming
# that PostgreSQL itself physically deletes Storage objects.
def test_document(deal_id,owner=SELLER,path=None):
    doc=uid()
    file_path=path or str(ORG)+"/deal/"+str(deal_id)+"/"+str(doc)+"-qa.pdf"
    mutate("INSERT INTO public.documents(id,organization_id,entity_type,entity_id,category,name,file_path,created_by) VALUES(%s,%s,'deal',%s,'outro','QA file',%s,%s)",(doc,ORG,deal_id,file_path,owner))
    return doc,file_path
protected,_=test_document(commission_deal)
unowned_doc,_=test_document(foreign_owner,ADMIN)
bad_path,_=test_document(draft_deal,path=str(OTHER)+"/deal/"+str(draft_deal)+"/qa.pdf")
doc,path=test_document(draft_deal)
check(denied("crm_detach_document_atomic",ORG,SELLER,protected),"closed deal documents protected")
check(denied("crm_detach_document_atomic",ORG,SELLER,unowned_doc,code="42501"),"unowned document denied")
check(denied("crm_detach_document_atomic",ORG,SELLER,bad_path),"foreign storage path denied")
check(denied("crm_detach_document_atomic",OTHER,FOREIGN,doc,code="42501"),"foreign document denied")
shared,_=test_document(draft_deal,path=path)
check(denied("crm_detach_document_atomic",ORG,SELLER,doc),"shared object protected")
mutate("DELETE FROM public.documents WHERE id=%s",(shared,))
detached=rpc("crm_detach_document_atomic",ORG,SELLER,doc)
check(detached["file_path"]==path and not detached["removed"],"document detached with pending cleanup receipt")
check(query("SELECT count(*) FROM public.documents WHERE id=%s",(doc,))[0]==0,"metadata removed")
check(query("SELECT removed_at IS NULL FROM crm_internal.document_cleanup_receipts WHERE document_id=%s",(doc,))[0],"cleanup pending durable")
check(rpc("crm_detach_document_atomic",ORG,SELLER,doc)==detached,"retry returns same pending receipt")
check(denied("crm_ack_document_cleanup",ORG,SELLER,doc,path+"x",code="42501"),"wrong cleanup path denied")
check(rpc("crm_ack_document_cleanup",ORG,SELLER,doc,path)["success"],"cleanup acknowledgment recorded")
check(rpc("crm_detach_document_atomic",ORG,SELLER,doc)["removed"],"completed cleanup replay")
check(query("SELECT NOT has_table_privilege('authenticated','crm_internal.document_cleanup_receipts','SELECT')")[0],"cleanup receipts private")
check(query("SELECT count(*) FROM public.documents WHERE id IN (%s,%s,%s)",(protected,unowned_doc,bad_path))[0]==3,"protected documents retained")


# The verified application server path must not be bypassable via raw authenticated DML.
for table in ("deals","deal_products","sales_orders","sales_order_items","sales_order_installments","documents","proposals","accounts","account_contacts","account_branches"):
    check(query("SELECT has_table_privilege('authenticated',%s,'SELECT') AND NOT has_table_privilege('authenticated',%s,'INSERT') AND NOT has_table_privilege('authenticated',%s,'UPDATE') AND NOT has_table_privilege('authenticated',%s,'DELETE') AND NOT has_table_privilege('authenticated',%s,'TRUNCATE')",(table,table,table,table,table))[0],"direct authenticated write denied:"+table)
    check(query("SELECT has_table_privilege('service_role',%s,'INSERT') AND has_table_privilege('service_role',%s,'UPDATE') AND has_table_privilege('service_role',%s,'DELETE')",(table,table,table))[0],"server writes retained:"+table)

editable,_=make_deal()
empty_account=uid()
mutate("INSERT INTO public.accounts(id,organization_id,name) VALUES(%s,%s,'Unlinked synthetic account')",(empty_account,ORG))
foreign_account=uid()
mutate("INSERT INTO public.accounts(id,organization_id,name) VALUES(%s,%s,'Foreign synthetic account')",(foreign_account,OTHER))
check(denied("crm_update_deal_atomic",ORG,SELLER,editable,Jsonb({"owner_id":str(ADMIN)}),code="42501"),"seller cannot reassign own deal")
check(denied("crm_update_deal_atomic",ORG,ADMIN,editable,Jsonb({"owner_id":str(FOREIGN)})),"foreign owner rejected")
check(denied("crm_update_deal_atomic",ORG,SELLER,editable,Jsonb({"account_id":str(foreign_account)})),"foreign account rejected")
check(denied("crm_update_deal_atomic",ORG,SELLER,editable,Jsonb({"stage":"won"})),"cannot bypass close RPC")
check(denied("crm_update_deal_atomic",ORG,SELLER,editable,Jsonb({"value":-1})),"negative value rejected")
check(denied("crm_update_deal_atomic",ORG,ADMIN,deal,Jsonb({"stage":"negotiation"})),"closed sale cannot reopen")
check(denied("crm_update_deal_atomic",ORG,ADMIN,deal,Jsonb({"commission_deduction":99})),"closed sale commission inputs frozen")
check(rpc("crm_update_deal_atomic",ORG,SELLER,editable,Jsonb({"account_id":str(empty_account),"probability":0}))["probability"]==0,"valid zero probability preserved")
check(denied("crm_delete_empty_record",ORG,ADMIN,"account",empty_account),"linked account protected")
check(denied("crm_delete_empty_record",ORG,ADMIN,"deal",deal),"won deal and orders protected")
check(denied("crm_delete_empty_record",ORG,SELLER,"deal",editable,code="42501"),"seller delete denied")
no_links=uid()
mutate("INSERT INTO public.deals(id,organization_id,title,company,owner_id,stage) VALUES(%s,%s,'Empty synthetic deal','Synthetic company',%s,'qualification')",(no_links,ORG,ADMIN))
check(rpc("crm_delete_empty_record",ORG,ADMIN,"deal",no_links)["success"],"empty draft deal deleted")
check(query("SELECT count(*) FROM public.deals WHERE id=%s",(no_links,))[0]==0,"empty deal absent")
check(rpc("crm_update_deal_atomic",ORG,SELLER,editable,Jsonb({"stage":"lost"}))["probability"]==0,"lost stage server probability")
check(query("SELECT lost_at IS NOT NULL FROM public.deals WHERE id=%s",(editable,))[0],"lost timestamp server generated")
check(rpc("crm_update_deal_atomic",ORG,SELLER,editable,Jsonb({"stage":"qualification"}))["lost_at"] is None,"reopen lost draft clears lost timestamp")
check(rpc("crm_update_deal_atomic",ORG,ADMIN,editable,Jsonb({"owner_id":str(ADMIN)}))["owner_id"]==str(ADMIN),"manager reassignment scoped")
check(denied("crm_update_deal_atomic",ORG,SELLER,editable,Jsonb({"title":"No"}),code="42501"),"previous owner cannot mutate reassigned deal")
created_scenario=rpc("crm_save_personal_scenario",ORG,ADMIN,Jsonb({"name":"Private planning","revenue_goal":900,"goal_mode":"revenue","quarterly_percentages":{"q1":25,"q2":25,"q3":25,"q4":25}}))
check(created_scenario["user_id"]==str(ADMIN),"personal scenario persisted under actor")
check(denied("crm_save_personal_scenario",ORG,ADMIN,Jsonb({"name":"Invalid","user_id":str(FOREIGN)})),"scenario spoofed owner rejected")
check(denied("crm_apply_goals_atomic",ORG,SELLER,created_scenario["id"],None,code="42501"),"unauthorized scenario distribution")
# The actual deployed proposal_versions table is parent-scoped, and proposals.created_by is text.
personal=uid()
mutate("INSERT INTO public.proposals(id,organization_id,title,status,created_by) VALUES(%s,%s,'Unlinked draft','draft',%s)",(personal,ORG,SELLER))
check(rpc("crm_delete_draft_proposal",ORG,SELLER,personal)["success"],"personal draft proposal correct creator type")
parent_doc,parent_path=test_document(draft_deal)
child_doc,_=test_document(draft_deal)
mutate("UPDATE public.documents SET parent_id=%s WHERE id=%s",(parent_doc,child_doc))
check(denied("crm_detach_document_atomic",ORG,SELLER,parent_doc),"parent document cascade prevented")
check(query("SELECT count(*) FROM public.documents WHERE id IN (%s,%s)",(parent_doc,child_doc))[0]==2,"document children preserved")
attach_path=str(ORG)+"/deal/"+str(draft_deal)+"/"+str(uid())+"-qa.pdf"
doc_payload=Jsonb({"name":"QA file","file_path":attach_path,"file_type":"application/pdf","file_size":12,"category":"outro"})
check(denied("crm_attach_document",ORG,SELLER, "deal", foreign_owner,doc_payload,code="42501"),"attach unowned deal denied")
check(denied("crm_attach_document",ORG,SELLER,"deal",draft_deal,doc_payload),"attach without reservation denied")
receipt=rpc("crm_reserve_storage_upload",ORG,SELLER,"deal",draft_deal,attach_path)
attached=rpc("crm_attach_document",ORG,SELLER,"deal",draft_deal,doc_payload)
check(query("SELECT state,linked_id FROM crm_internal.storage_upload_intents WHERE id=%s",(receipt["id"],))==("linked",uuid.UUID(attached["id"])),"document and upload receipt linked atomically")
check(attached["file_path"]==attach_path,"scoped document attached")
check(denied("crm_attach_document",ORG,SELLER,"deal",draft_deal,doc_payload),"path reuse denied")
check(rpc("crm_detach_document_atomic",ORG,SELLER,attached["id"])["success"],"attached document detached")
check(denied("crm_attach_document",ORG,SELLER,"deal",draft_deal,doc_payload),"detached path cannot be reused")
check(product_denied("add",[{"name":"Fraction","quantity":1.5,"unit_price":10}],pdeal),"fractional quantity rejected before integer cast")


# Recovery only removes known, definitively rejected uploads. A stale,
# transport-ambiguous reservation must stay outside the deletion queue.
orphan_path=str(ORG)+"/deal/"+str(draft_deal)+"/"+str(uid())+"-orphan.pdf"
uncertain_path=str(ORG)+"/deal/"+str(draft_deal)+"/"+str(uid())+"-uncertain.pdf"
check(denied("crm_reserve_storage_upload",ORG,SELLER,"deal",draft_deal,str(OTHER)+"/deal/"+str(draft_deal)+"/"+str(uid())+"-qa.pdf"),"foreign path reservation denied")
orphan=rpc("crm_reserve_storage_upload",ORG,SELLER,"deal",draft_deal,orphan_path)
uncertain=rpc("crm_reserve_storage_upload",ORG,SELLER,"deal",draft_deal,uncertain_path)
check(denied("crm_reserve_storage_upload",ORG,SELLER,"deal",draft_deal,orphan_path),"path reserved only once")
check(denied("crm_abandon_storage_upload",ORG,ADMIN,orphan["id"],code="42501"),"different actor cannot declare definitive upload rejection")
check(denied("crm_orphan_cleanup",ORG,ADMIN,uncertain["id"],False,None),"ambiguous upload not removable")
check(denied("crm_abandon_storage_upload",ORG,SELLER,receipt["id"]),"linked upload never abandoned")
check(rpc("crm_abandon_storage_upload",ORG,SELLER,orphan["id"])["success"],"definite failure queued")
check(denied("crm_attach_document",ORG,SELLER,"deal",draft_deal,Jsonb({"name":"orphan.pdf","file_path":orphan_path,"file_type":"application/pdf","file_size":12,"category":"outro"})),"abandoned path cannot attach")
mutate("UPDATE crm_internal.storage_upload_intents SET created_at=now()-interval '25 hours' WHERE id=%s",(uncertain["id"],))
check(denied("crm_storage_maintenance_snapshot",ORG,SELLER,10,code="42501"),"seller cannot manage maintenance")
check(denied("crm_storage_maintenance_snapshot",ORG,ADMIN,101),"maintenance bounded")
snapshot=rpc("crm_storage_maintenance_snapshot",ORG,ADMIN,100)
check(snapshot["orphan_count"]==1 and snapshot["uncertain_count"]==1,"known orphan separated from uncertain upload")
check({"kind":"orphan","id":orphan["id"]} in snapshot["pending"] and all(x["id"]!=uncertain["id"] for x in snapshot["pending"]),"only definitive orphan queued")
check(rpc("crm_storage_maintenance_snapshot",OTHER,FOREIGN,100)["orphan_count"]==0,"maintenance tenant scope")
prepared=rpc("crm_orphan_cleanup",ORG,ADMIN,orphan["id"],False,None)
check(prepared["file_path"]==orphan_path and not prepared["removed"],"orphan prepared from authoritative receipt")
check(denied("crm_orphan_cleanup",ORG,ADMIN,orphan["id"],True,uncertain_path),"wrong ack path denied")
check(rpc("crm_orphan_cleanup",ORG,ADMIN,orphan["id"],True,orphan_path)["removed"],"physical cleanup ack persisted")
check(rpc("crm_orphan_cleanup",ORG,ADMIN,orphan["id"],False,None)["removed"],"orphan cleanup replay")
check(rpc("crm_storage_maintenance_snapshot",ORG,ADMIN,100)["orphan_count"]==0,"completed orphan removed from queue")
check(query("SELECT state FROM crm_internal.storage_upload_intents WHERE id=%s",(uncertain["id"],))[0]=="reserved","uncertain object never altered")
check(query("SELECT NOT has_table_privilege('authenticated','crm_internal.storage_upload_intents','SELECT')")[0],"upload intents private")


# Alternative server actions cannot bypass atomic ownership and suggestion rules.
archive_target, next_owner = uid(), uid()
for actor, name in ((archive_target,"Archive target"),(next_owner,"Receiving seller")):
    mutate("INSERT INTO auth.users(id) VALUES(%s)",(actor,))
    mutate("INSERT INTO public.profiles(id,organization_id,role,status,full_name) VALUES(%s,%s,'vendedor','active',%s)",(actor,ORG,name))
open_deal,_=make_deal(owner=archive_target,products=False)
won_deal,_=make_deal(owner=archive_target,products=False,stage="won")
lost_deal,_=make_deal(owner=archive_target,products=False,stage="lost")
check(denied("crm_archive_user_atomic",ORG,SELLER,archive_target,next_owner,code="42501"),"seller cannot archive")
check(denied("crm_archive_user_atomic",ORG,ADMIN,ADMIN,next_owner,code="42501"),"cannot archive self")
check(denied("crm_archive_user_atomic",ORG,ADMIN,archive_target,archive_target,code="42501"),"cannot transfer to archived identity")
check(denied("crm_archive_user_atomic",ORG,ADMIN,archive_target,FOREIGN),"foreign transfer denied")
check(denied("crm_archive_user_atomic",ORG,ADMIN,archive_target,SUPPORT),"support transfer denied")
inject("profiles","UPDATE",sql.SQL("NEW.id = '{}'::uuid AND NEW.status = 'inactive'").format(sql.SQL(str(archive_target))))
try:
    check(denied("crm_archive_user_atomic",ORG,ADMIN,archive_target,next_owner),"archive failure rolls back handoff")
    check(query("SELECT owner_id FROM public.deals WHERE id=%s",(open_deal,))[0]==archive_target,"portfolio rollback")
finally:
    uninject("profiles")
archived=rpc("crm_archive_user_atomic",ORG,ADMIN,archive_target,next_owner)
check(archived["success"] and archived["transferred"]==1,"only open portfolio transferred")
check(query("SELECT owner_id,owner FROM public.deals WHERE id=%s",(open_deal,))==(next_owner,"Receiving seller"),"owner id and label aligned")
check(query("SELECT count(*) FROM public.deals WHERE id IN (%s,%s) AND owner_id=%s",(won_deal,lost_deal,archive_target))[0]==2,"won and lost history preserved")
check(query("SELECT status FROM public.profiles WHERE id=%s",(archive_target,))[0]=="inactive","archive confirmed")
check(denied("crm_archive_user_atomic",ORG,ADMIN,archive_target,next_owner),"inactive target cannot replay a transfer")

def suggestion(email,org=ORG):
    key=uid()
    mutate("INSERT INTO public.contact_suggestions(id,organization_id,name,email,phone,role,status) VALUES(%s,%s,'Synthetic sender',%s,'123','QA role','pending')",(key,org,email))
    return key
s1=suggestion("suggestion-1@example.invalid")
check(denied("crm_resolve_contact_suggestion",ORG,SELLER,s1,"approve",foreign_account,None,code="42501"),"suggestion foreign account denied")
check(denied("crm_resolve_contact_suggestion",OTHER,FOREIGN,s1,"reject",None,None,code="42501"),"foreign suggestion denied")
check(denied("crm_resolve_contact_suggestion",ORG,SELLER,s1,"approve",None,Jsonb({"name":"New","cnpj":"22222222000122","ie":"QA","organization_id":str(OTHER)})),"suggestion forged account fields denied")
new_details=Jsonb({"name":"Suggestion QA company","cnpj":"87654321000123","ie":"QA"})
before=counts()
inject("contact_suggestions","UPDATE",sql.SQL("NEW.status = 'approved'"))
try:
    check(denied("crm_resolve_contact_suggestion",ORG,SELLER,s1,"approve",None,new_details),"suggestion finalization failure")
    check(counts()==before and query("SELECT status FROM public.contact_suggestions WHERE id=%s",(s1,))[0]=="pending","new account and contact rolled back")
finally:
    uninject("contact_suggestions")
outcomes=race(lambda:rpc("crm_resolve_contact_suggestion",ORG,SELLER,s1,"approve",None,new_details),
              lambda:rpc("crm_resolve_contact_suggestion",ORG,SELLER,s1,"approve",None,new_details))
check(all(x[0]=="ok" for x in outcomes),"same suggestion concurrent retry")
results=[x[1] for x in outcomes]
check(sum(not x["replayed"] for x in results)==1 and results[0]["contact_id"]==results[1]["contact_id"],"one suggestion receipt and contact")
s_result=results[0]
check(query("SELECT email,mobile_phone,role FROM public.account_contacts WHERE id=%s",(s_result["contact_id"],))==("suggestion-1@example.invalid","123","QA role"),"contact mapped from stored suggestion")
check(denied("crm_resolve_contact_suggestion",ORG,SELLER,s1,"reject",None,None),"completed suggestion cannot change decision")
s2=suggestion("suggestion-2@example.invalid")
check(rpc("crm_resolve_contact_suggestion",ORG,SUPPORT,s2,"approve",s_result["account_id"],None)["success"],"known support role preserves prior suggestion workflow")
s3=suggestion("suggestion-ignore@example.invalid")
check(rpc("crm_resolve_contact_suggestion",ORG,SELLER,s3,"ignore",None,None)["success"],"blacklist and status committed")
check(rpc("crm_resolve_contact_suggestion",ORG,SELLER,s3,"ignore",None,None)["replayed"],"blacklist replay")
check(query("SELECT count(*) FROM public.contact_blacklists WHERE organization_id=%s AND email='suggestion-ignore@example.invalid'",(ORG,))[0]==1,"blacklist uses stored email once")
check(denied("crm_resolve_contact_suggestion",ORG,SELLER,s3,"approve",s_result["account_id"],None),"ignored suggestion cannot approve")
s4=suggestion("suggestion-reject@example.invalid")
check(rpc("crm_resolve_contact_suggestion",ORG,SELLER,s4,"reject",None,None)["success"],"reject confirmed")
check(rpc("crm_resolve_contact_suggestion",ORG,SELLER,s4,"reject",None,None)["replayed"],"reject replay")
for table in ("contact_suggestions","contact_blacklists"):
    check(query("SELECT NOT has_table_privilege('authenticated',%s,'INSERT') AND NOT has_table_privilege('authenticated',%s,'UPDATE')",("public."+table,"public."+table))[0],"direct suggestion DML denied:"+table)


# Authoritative analysis, stale result and nonowner boundary.
analysis_deal,_=make_deal()
analysis_other,_=make_deal(owner=ADMIN)
check(denied("crm_deal_analysis_snapshot",ORG,SELLER,analysis_other,code="42501"),"analysis same tenant nonowner denied")
check(denied("crm_deal_analysis_snapshot",ORG,SUPPORT,analysis_deal,code="42501"),"analysis support denied")
snap=rpc("crm_deal_analysis_snapshot",ORG,SELLER,analysis_deal)
check(snap["id"]==str(analysis_deal) and set(snap["snapshot"])=={"value","stage","probability","days_in_stage","activities"},"analysis minimizes snapshot")
diagnosis=Jsonb({"healthScore":72,"trend":"stable","riskFactors":["QA risk"]})
mutate("UPDATE public.deals SET probability=25 WHERE id=%s",(analysis_deal,))
check(denied("crm_commit_deal_analysis",ORG,SELLER,analysis_deal,snap["token"],diagnosis),"analysis stale snapshot denied")
snap=rpc("crm_deal_analysis_snapshot",ORG,SELLER,analysis_deal)
check(denied("crm_commit_deal_analysis",ORG,SELLER,analysis_deal,snap["token"],Jsonb({"healthScore":101,"trend":"stable","riskFactors":[]})),"invalid health score rejected")
check(rpc("crm_commit_deal_analysis",ORG,SELLER,analysis_deal,snap["token"],diagnosis)["success"],"analysis commit receipt")
check(query("SELECT health_score,health_trend,risk_factors FROM public.deals WHERE id=%s",(analysis_deal,))==(72,"stable",["QA risk"]),"analysis persisted")
check(denied("crm_commit_deal_analysis",ORG,SELLER,analysis_deal,snap["token"],diagnosis),"analysis old token cannot overwrite")

# Actual concurrent proposal creation and durable number allocation.
draft_deal,_=make_deal()
draft_other,_=make_deal(owner=ADMIN)
draft_details=Jsonb({"title":"QA draft","template_id":"executivo","content_json":{"editableTexts":{"proposalTitle":"QA draft"}}})
check(denied("crm_create_proposal_draft",ORG,SELLER,draft_other,True,draft_details,code="42501"),"proposal same tenant nonowner denied")
check(denied("crm_create_proposal_draft",ORG,SUPPORT,draft_deal,True,draft_details,code="42501"),"proposal support denied")
check(denied("crm_create_proposal_draft",ORG,SELLER,draft_deal,False,Jsonb({"title":"QA","account_id":str(foreign_account)}),code="42501"),"proposal foreign account denied")
check(denied("crm_create_proposal_draft",ORG,SELLER,draft_deal,False,Jsonb({"title":"QA","status":"signed"})),"proposal caller cannot forge status")
mutate("INSERT INTO public.deal_products(organization_id,deal_id,name,quantity,unit_price,is_optional) VALUES(%s,%s,'Optional QA',1,500,true)",(ORG,draft_deal))
drafts=race(lambda:rpc("crm_create_proposal_draft",ORG,SELLER,draft_deal,True,draft_details),
            lambda:rpc("crm_create_proposal_draft",ORG,SELLER,draft_deal,True,draft_details))
check(all(x[0]=="ok" for x in drafts),"concurrent proposal creation")
dp=[x[1] for x in drafts]
check(len({x["number"] for x in dp})==2 and {x["version"] for x in dp}=={1,2},"number and version allocated atomically")
check(all(x["total"]==20 and len(x["products_json"])==2 and x["status"]=="draft" for x in dp),"editor preserves optional exclusion and product snapshot")
counter_before=query("SELECT last_number FROM crm_internal.proposal_number_counters WHERE organization_id=%s",(ORG,))[0]
inject("proposals","INSERT",sql.SQL("NEW.title='QA draft'"))
try:
    check(denied("crm_create_proposal_draft",ORG,SELLER,draft_deal,True,draft_details),"proposal insert failure")
    check(query("SELECT last_number FROM crm_internal.proposal_number_counters WHERE organization_id=%s",(ORG,))[0]==counter_before,"number allocation rollback")
finally:
    uninject("proposals")
deleted=uuid.UUID(dp[0]["id"])
check(rpc("crm_delete_draft_proposal",ORG,SELLER,deleted)["success"],"delete eligible numbered draft")
after_delete=rpc("crm_create_proposal_draft",ORG,SELLER,draft_deal,True,draft_details)
check(after_delete["number"] not in {x["number"] for x in dp},"deleted proposal number never reused")
check(query("SELECT NOT has_table_privilege('authenticated','crm_internal.proposal_number_counters','SELECT')")[0],"proposal counter private")

# Same row lock for public and administrative proposal transitions.
lifecycle=uuid.UUID(after_delete["id"])
check(denied("crm_update_proposal_lifecycle",ORG,SUPPORT,lifecycle,Jsonb({"status":"sent"}),code="42501"),"proposal status support denied")
other_prop=rpc("crm_create_proposal_draft",ORG,ADMIN,draft_other,True,draft_details)
check(denied("crm_update_proposal_lifecycle",ORG,SELLER,uuid.UUID(other_prop["id"]),Jsonb({"status":"sent"}),code="42501"),"proposal status nonowner denied")
check(denied("crm_update_proposal_lifecycle",ORG,SELLER,lifecycle,Jsonb({"public_token":"forged"})),"caller cannot set token")
check(rpc("get_proposal_by_public_token",after_delete["public_token"]) is None,"draft link unavailable")
issued=rpc("crm_update_proposal_lifecycle",ORG,SELLER,lifecycle,Jsonb({"status":"sent","allow_signature":True}))
check(issued["status"]=="sent" and issued["sent_at"] and issued["public_token"]==after_delete["public_token"],"issue receipt preserves token")
check(denied("crm_update_proposal_lifecycle",ORG,SELLER,lifecycle,Jsonb({"status":"draft"})),"issued history cannot regress")
viewed=rpc("get_proposal_by_public_token",issued["public_token"])
check(viewed["status"]=="viewed" and viewed["viewed_at"],"public view returns committed status")
check(rpc("get_proposal_by_public_token",issued["public_token"])["viewed_at"]==viewed["viewed_at"],"view timestamp preserved")
check(denied("crm_update_proposal_lifecycle",ORG,SELLER,lifecycle,Jsonb({"status":"sent"})),"viewed history cannot regress")
sig_args=(issued["public_token"],"data:image/png;base64,AAAA","draw","Synthetic signer","qa@example.invalid",None,None,None,None)
bad_sig=(*sig_args[:1],"https://example.invalid/signature",*sig_args[2:])
check(not rpc("sign_proposal",*bad_sig)["success"],"untrusted signature URL denied")
inject("proposals","UPDATE",sql.SQL("NEW.status='signed'"))
try:
    check(denied("sign_proposal",*sig_args),"signature status failure")
    check(query("SELECT count(*) FROM public.proposal_signatures WHERE proposal_id=%s",(lifecycle,))[0]==0,"signature rollback on status failure")
finally:
    uninject("proposals")
signed_outcomes=race(lambda:rpc("sign_proposal",*sig_args),lambda:rpc("sign_proposal",*sig_args))
check(all(x[0]=="ok" and x[1]["success"] for x in signed_outcomes),"identical concurrent signatures replay")
check(len({x[1]["signatureId"] for x in signed_outcomes})==1 and sum(not x[1]["replayed"] for x in signed_outcomes)==1,"one signature receipt")
check(query("SELECT count(*) FROM public.proposal_signatures WHERE proposal_id=%s",(lifecycle,))[0]==1,"one signature row")
check(query("SELECT status,interaction_status FROM public.proposals WHERE id=%s",(lifecycle,))==("signed","signed"),"signature and status committed together")
different=(*sig_args[:3],"Other signer","other@example.invalid",*sig_args[5:])
check(not rpc("sign_proposal",*different)["success"],"different second signer denied")
check(denied("crm_update_proposal_lifecycle",ORG,SELLER,lifecycle,Jsonb({"status":"rejected"})),"signed proposal terminal")
check(query("SELECT count(*) FROM crm_internal.proposal_lifecycle_events WHERE proposal_id=%s AND source='public_sign'",(lifecycle,))[0]==1,"one signature audit event")
check(query("SELECT NOT has_table_privilege('authenticated','crm_internal.proposal_lifecycle_events','SELECT') AND NOT has_table_privilege('authenticated','public.proposal_signatures','INSERT')")[0],"lifecycle evidence private")
manual=rpc("crm_create_proposal_draft",ORG,SELLER,draft_deal,True,draft_details)
manual_id=uuid.UUID(manual["id"])
check(rpc("crm_update_proposal_lifecycle",ORG,SELLER,manual_id,Jsonb({"status":"signed"}))["signed_at"],"manual acceptance retains existing behavior")
check(query("SELECT count(*) FROM public.proposal_signatures WHERE proposal_id=%s",(manual_id,))[0]==0,"manual acceptance is not fabricated signature")
check(not rpc("sign_proposal",manual["public_token"],*sig_args[1:])["success"],"manual acceptance cannot be replayed as signature")

# Actual competition between public signing and an internal terminal decision.
contest=rpc("crm_create_proposal_draft",ORG,SELLER,draft_deal,True,draft_details)
contest_id=uuid.UUID(contest["id"])
contest=rpc("crm_update_proposal_lifecycle",ORG,SELLER,contest_id,Jsonb({"status":"sent","allow_signature":True}))
contest_args=(contest["public_token"],*sig_args[1:])
competition=race(lambda:rpc("crm_update_proposal_lifecycle",ORG,SELLER,contest_id,Jsonb({"status":"rejected"})),
                 lambda:rpc("sign_proposal",*contest_args))
winner=query("SELECT status FROM public.proposals WHERE id=%s",(contest_id,))[0]
signature_count=query("SELECT count(*) FROM public.proposal_signatures WHERE proposal_id=%s",(contest_id,))[0]
check((winner=="signed" and signature_count==1 and competition[0][0]=="error" and competition[1][0]=="ok" and competition[1][1]["success"])
   or (winner=="rejected" and signature_count==0 and competition[0][0]=="ok" and competition[1][0]=="ok" and not competition[1][1]["success"]),
   "public signature versus manual rejection has one winner")
blocked=rpc("crm_create_proposal_draft",ORG,SELLER,draft_deal,True,draft_details)
blocked=rpc("crm_update_proposal_lifecycle",ORG,SELLER,uuid.UUID(blocked["id"]),Jsonb({"status":"sent","allow_signature":False}))
check(not rpc("sign_proposal",blocked["public_token"],*sig_args[1:])["success"],"signature-disabled proposal rejected")
check(denied("crm_update_proposal_lifecycle",OTHER,FOREIGN,lifecycle,Jsonb({"status":"rejected"}),code="42501"),"foreign proposal status denied")

# Atomic customer account save, stable children, references and import.
acc_input=Jsonb({"name":"QA Account transaction","cnpj":"98.765.432/0001-11"})
contact_input=Jsonb([{"name":"QA Contact","email":"atomic-account@example.invalid","is_primary":True}])
branch_input=Jsonb([{"name":"QA Branch","cnpj":"98.765.432/0002-00"}])
before=counts()
inject("account_branches","INSERT",sql.SQL("NEW.name='QA Branch'"))
try:
    check(denied("crm_save_account_atomic",ORG,SELLER,"create",None,acc_input,contact_input,branch_input),"branch insert failure rolls back entire account")
    check(counts()==before,"no partial company or contact")
finally:
    uninject("account_branches")
saved=rpc("crm_save_account_atomic",ORG,SELLER,"create",None,acc_input,contact_input,branch_input)
acc_id=uuid.UUID(saved["id"])
contact_id=query("SELECT id FROM public.account_contacts WHERE account_id=%s",(acc_id,))[0]
branch_id=query("SELECT id FROM public.account_branches WHERE account_id=%s",(acc_id,))[0]
check(saved["success"] and saved["created"],"account created with receipt")
check(denied("crm_save_account_atomic",OTHER,FOREIGN,"update",acc_id,Jsonb({"name":"Foreign"}),None,None,code="42501"),"foreign account denied")
updated=rpc("crm_save_account_atomic",ORG,SELLER,"update",acc_id,Jsonb({"name":"QA Edited"}),
    Jsonb([{"id":str(contact_id),"name":"QA Contact edited"}]),Jsonb([{"id":str(branch_id),"name":"QA Branch edited"}]))
check(updated["id"]==str(acc_id) and not updated["created"],"account update receipt")
check(query("SELECT name,email FROM public.account_contacts WHERE id=%s",(contact_id,))==("QA Contact edited","atomic-account@example.invalid"),"contact identity and omitted fields preserved")
check(query("SELECT name FROM public.account_branches WHERE id=%s",(branch_id,))[0]=="QA Branch edited","branch identity preserved")
ref_deal,_=make_deal()
mutate("UPDATE public.deals SET client_contact_id=%s WHERE id=%s",(contact_id,ref_deal))
check(denied("crm_save_account_atomic",ORG,SELLER,"update",acc_id,Jsonb({"name":"Rollback name"}),Jsonb([]),None),"referenced contact protected")
check(query("SELECT name FROM public.accounts WHERE id=%s",(acc_id,))[0]=="QA Edited","account edit rolled back when referenced child removal rejected")
check(query("SELECT client_contact_id FROM public.deals WHERE id=%s",(ref_deal,))[0]==contact_id,"historical contact link intact")
foreign_child=uid()
mutate("INSERT INTO public.account_contacts(id,organization_id,account_id,name,email) VALUES(%s,%s,%s,'QA foreign contact','foreign-atomic@example.invalid')",(foreign_child,OTHER,foreign_account))
check(denied("crm_save_account_atomic",ORG,SELLER,"update",acc_id,Jsonb({}),Jsonb([{"id":str(foreign_child),"name":"Forged"}]),None,code="42501"),"foreign child denied")
imported=rpc("crm_save_account_atomic",ORG,SELLER,"import",None,Jsonb({"name":"QA Imported","cnpj":"98765432000111"}),
    Jsonb([{"name":"QA Imported contact","email":"atomic-account@example.invalid"}]),None)
check(imported["id"]==str(acc_id) and not imported["created"],"normalized CNPJ import updates existing account")
check(query("SELECT name FROM public.account_contacts WHERE id=%s",(contact_id,))[0]=="QA Imported contact","import preserves contact identity")
check(query("SELECT count(*) FROM public.account_branches WHERE account_id=%s",(acc_id,))[0]==1,"import does not delete branches")
check(denied("crm_save_account_atomic",ORG,SELLER,"import",None,Jsonb({"name":"QA Other","cnpj":"98.765.432/0003-11"}),contact_input,None),"import cannot move existing contact to another account")
check(query("SELECT count(*) FROM public.accounts WHERE cnpj='98.765.432/0003-11'")[0]==0,"conflicting account import rolled back")
check(denied("crm_save_account_atomic",ORG,SELLER,"create",None,acc_input,None,None),"duplicate normalized CNPJ refused")
# Standalone contact writes obey the same scoped parent and history contract.
check(denied("crm_mutate_contact_atomic",ORG,SELLER,"create",None,Jsonb({"name":"QA Foreign","account_id":str(foreign_account)}),code="42501"),"contact creation cannot bind foreign account")
check(denied("crm_mutate_contact_atomic",ORG,SELLER,"update",foreign_child,Jsonb({"name":"QA Foreign"}),code="42501"),"foreign contact update denied")
check(denied("crm_mutate_contact_atomic",ORG,SELLER,"delete",foreign_child,Jsonb({}),code="42501"),"foreign contact delete denied")
check(denied("crm_mutate_contact_atomic",ORG,SELLER,"create",None,Jsonb({"name":"QA Forged","organization_id":str(OTHER)})),"contact caller cannot forge tenant")
check(denied("crm_mutate_contact_atomic",ORG,SELLER,"delete",contact_id,Jsonb({})),"referenced contact delete denied")
check(denied("crm_mutate_contact_atomic",ORG,SELLER,"update",contact_id,Jsonb({"account_id":None})),"referenced contact cannot move")
standalone=rpc("crm_mutate_contact_atomic",ORG,SELLER,"create",None,Jsonb({"name":"QA Standalone","email":"standalone-qa@example.invalid","linkedin":"https://example.invalid"}))
standalone_id=uuid.UUID(standalone["id"])
check(standalone["contact"]["account_id"] is None,"standalone contact preserved")
check(denied("crm_mutate_contact_atomic",ORG,SELLER,"create",None,Jsonb({"name":"QA duplicate","email":"STANDALONE-QA@example.invalid"})),"duplicate contact identity denied")
check(rpc("crm_mutate_contact_atomic",ORG,SELLER,"update",standalone_id,Jsonb({"account_id":str(acc_id)}))["contact"]["account_id"]==str(acc_id),"valid tenant account bind")
check(query("SELECT linkedin FROM public.account_contacts WHERE id=%s",(standalone_id,))[0]=="https://example.invalid","partial contact update preserves other fields")
check(rpc("crm_mutate_contact_atomic",ORG,SELLER,"delete",standalone_id,Jsonb({}))["success"],"unreferenced contact delete receipt")
check(denied("crm_mutate_contact_atomic",ORG,SELLER,"delete",standalone_id,Jsonb({}),code="42501"),"missing contact cannot report deletion success")

# Contract document lifecycle: single database authority, complete bounded read,
# stale edit protection and an authenticated internal acceptance, not client signature.
mutate("UPDATE public.profiles SET full_name='QA Internal Actor' WHERE id=%s",(SELLER,))
contract_deal,_=make_deal()
colleague_deal,_=make_deal(owner=ADMIN)
contract_input={"title":"QA contract","type":"service","deal_id":str(contract_deal),"content_json":{"text":"Synthetic approved text"}}
check(denied("crm_mutate_contract_atomic",ORG,SELLER,"create",None,None,Jsonb({"title":"Unlinked","company_name":"QA","value":0}),code="42501"),"seller cannot create unowned contract")
check(denied("crm_mutate_contract_atomic",ORG,SELLER,"create",None,None,Jsonb({**contract_input,"deal_id":str(colleague_deal)}),code="42501"),"seller cannot create on colleague deal")
check(denied("crm_mutate_contract_atomic",ORG,SELLER,"create",None,None,Jsonb({**contract_input,"status":"signed"})),"cannot forge contract status")
check(denied("crm_mutate_contract_atomic",ORG,SELLER,"create",None,None,Jsonb({**contract_input,"proposal_id":str(other_prop["id"])}),code="42501"),"proposal must match same deal")
contract=rpc("crm_mutate_contract_atomic",ORG,SELLER,"create",None,None,Jsonb(contract_input))["contract"]
contract_id=uuid.UUID(contract["id"])
initial_version=contract["version_token"]
check(contract["status"]=="draft" and contract["value"]==20 and contract["company_name"]=="Synthetic company","contract derives linked values")
check(contract["content_json"]["text"]=="Synthetic approved text" and contract["acceptance"] is None,"stored text and no fabricated signature")
unlinked=rpc("crm_mutate_contract_atomic",ORG,ADMIN,"create",None,None,Jsonb({"title":"QA unlinked","company_name":"QA","value":0}))["contract"]
colleague=rpc("crm_mutate_contract_atomic",ORG,ADMIN,"create",None,None,Jsonb({**contract_input,"deal_id":str(colleague_deal)}))["contract"]
seller_list=rpc("crm_read_contracts",ORG,SELLER,None)
check(contract["id"] in {r["id"] for r in seller_list["contracts"]} and unlinked["id"] not in {r["id"] for r in seller_list["contracts"]} and colleague["id"] not in {r["id"] for r in seller_list["contracts"]},"seller list only owned contracts")
check(all("content_json" not in r and "signature_image" not in r for r in seller_list["contracts"]),"list excludes document body and raw signature")
admin_list=rpc("crm_read_contracts",ORG,ADMIN,None)
check(unlinked["id"] in {r["id"] for r in admin_list["contracts"]} and colleague["id"] in {r["id"] for r in admin_list["contracts"]},"admin sees scoped unlinked and colleague")
check(denied("crm_read_contracts",OTHER,FOREIGN,contract_id,code="42501"),"cross tenant document denied")
check(denied("crm_read_contracts",ORG,SUPPORT,None,code="42501"),"support contract list denied")
check(denied("crm_read_contracts",ORG,SELLER,uuid.UUID(colleague["id"]),code="42501"),"seller colleague detail denied")
check(denied("crm_mutate_contract_atomic",ORG,SELLER,"update",contract_id,initial_version,Jsonb({"deal_id":str(colleague_deal)})),"contract reparent denied")
check(denied("crm_mutate_contract_atomic",ORG,SELLER,"update",contract_id,initial_version,Jsonb({"value":999})),"linked value preserved")
edited=rpc("crm_mutate_contract_atomic",ORG,SELLER,"update",contract_id,initial_version,Jsonb({"content_json":{"text":"Revised synthetic document"}}))["contract"]
check(edited["version_token"]!=initial_version and edited["content_json"]["text"]=="Revised synthetic document","version updates after edit")
check(denied("crm_mutate_contract_atomic",ORG,SELLER,"update",contract_id,initial_version,Jsonb({"title":"stale"})),"stale edit denied")
check(denied("crm_mutate_contract_atomic",ORG,SELLER,"accept",contract_id,edited["version_token"],Jsonb({"confirmed":False})),"consent required")
check(denied("crm_mutate_contract_atomic",ORG,ADMIN,"accept",uuid.UUID(unlinked["id"]),unlinked["version_token"],Jsonb({"confirmed":True})),"no acceptance without document")
inject("contracts","UPDATE",sql.SQL("NEW.status='signed'"))
try:
    check(denied("crm_mutate_contract_atomic",ORG,SELLER,"accept",contract_id,edited["version_token"],Jsonb({"confirmed":True})),"acceptance failure")
    check(query("SELECT count(*) FROM crm_internal.contract_acceptances WHERE contract_id=%s",(contract_id,))[0]==0,"acceptance receipt rolled back")
finally:
    uninject("contracts")
accept_args=(ORG,SELLER,"accept",contract_id,edited["version_token"],Jsonb({"confirmed":True}))
receipts=race(lambda:rpc("crm_mutate_contract_atomic",*accept_args),lambda:rpc("crm_mutate_contract_atomic",*accept_args))
check(all(x[0]=="ok" and x[1]["contract"]["acceptance"]["matches_document"] for x in receipts),"concurrent identical internal acceptance replay")
check(sum(not x[1]["replayed"] for x in receipts)==1,"single internal acceptance")
accepted=rpc("crm_read_contracts",ORG,SELLER,contract_id)["contract"]
check(accepted["acceptance"]["actor_name"]=="QA Internal Actor" and accepted["status"]=="signed","actual authenticated actor and status")
check(query("SELECT signature_image FROM public.contracts WHERE id=%s",(contract_id,))[0] is None,"no fabricated signature image")
check(denied("crm_mutate_contract_atomic",ORG,ADMIN,"accept",contract_id,edited["version_token"],Jsonb({"confirmed":True})),"different actor cannot replay acceptance")
check(denied("crm_mutate_contract_atomic",ORG,SELLER,"update",contract_id,accepted["version_token"],Jsonb({"title":"rewrite"})),"accepted document immutable")
check(denied("crm_mutate_contract_atomic",ORG,SELLER,"delete",contract_id,accepted["version_token"],Jsonb({})),"accepted history cannot delete")
check(rpc("crm_mutate_contract_atomic",ORG,ADMIN,"delete",uuid.UUID(unlinked["id"]),unlinked["version_token"],Jsonb({}))["success"],"unlinked draft deletion confirmed")
check(query("SELECT NOT has_table_privilege('authenticated','public.contracts','SELECT') AND NOT has_table_privilege('authenticated','public.contracts','UPDATE') AND NOT has_table_privilege('authenticated','crm_internal.contract_acceptances','SELECT')")[0],"raw contract and acceptance API denied")
# More than the historic PostgREST row cap in a single consistent scoped snapshot.
mutate("INSERT INTO public.contracts(organization_id,title,company_name,deal_id) SELECT %s,'QA list '||g,'QA',%s FROM generate_series(1,1100) g",(ORG,contract_deal))
large=rpc("crm_read_contracts",ORG,SELLER,None)
check(large["count"]==len(large["contracts"]) and large["count"]>=1101,"complete scoped list beyond 1000")
# Fill the seller's actual scoped list to the existing explicit limit. Use a
# unique fixture marker and remove only the additional disposable records.
contract_cap_extra=5000-large["count"]
check(contract_cap_extra>0,"contract limit fixture has room")
try:
    mutate("INSERT INTO public.contracts(organization_id,title,company_name,deal_id,created_at) SELECT %s,'QA cap '||g,'QA',%s,'2000-01-01T00:00:00Z' FROM generate_series(1,%s) g",(ORG,contract_deal,contract_cap_extra))
    at_cap=rpc("crm_read_contracts",ORG,SELLER,None)
    ids=[x["id"] for x in at_cap["contracts"]]
    expected=query("SELECT array_agg(c.id::text ORDER BY c.created_at DESC NULLS LAST,c.id DESC) FROM public.contracts c JOIN public.deals d ON d.id=c.deal_id AND d.organization_id=c.organization_id WHERE c.organization_id=%s AND d.owner_id=%s AND (c.proposal_id IS NULL OR EXISTS(SELECT 1 FROM public.proposals p WHERE p.id=c.proposal_id AND p.organization_id=c.organization_id AND p.deal_id IS NOT DISTINCT FROM c.deal_id))",(ORG,SELLER))[0]
    check(at_cap["count"]==len(ids)==len(set(ids))==5000 and ids==expected,"contract cap complete unique stable scoped list")
    check(all(x["organization_id"]==str(ORG) for x in at_cap["contracts"]) and colleague["id"] not in ids,"contract cap preserves owner and tenant isolation")
    check(rpc("crm_read_contracts",ORG,SELLER,None)["contracts"]==at_cap["contracts"],"contract cap repeat snapshot stable")
    mutate("INSERT INTO public.contracts(organization_id,title,company_name,deal_id) VALUES(%s,'QA cap overflow','QA',%s)",(ORG,contract_deal))
    try:
        rpc("crm_read_contracts",ORG,SELLER,None)
    except psycopg.Error as e:
        check(e.diag.message_primary=="CRM_CONTRACT_LIST_LIMIT","contract 5001 rejects entire list")
    else:
        raise AssertionError("contract 5001 must reject instead of truncate")
finally:
    mutate("DELETE FROM public.contracts WHERE organization_id=%s AND deal_id=%s AND title LIKE 'QA cap %%'",(ORG,contract_deal))


# Real runtime v1: actual committed deal events, scoped task writes, authoritative
# receipts, atomic per-rule actions, no-op/retry safety and preserved legacy.
def automation_rule(name, trigger="deal_created", titles=("QA runtime task",)):
    return {"name":name,"description":"Synthetic rule","category":"followup",
            "trigger":{"type":trigger,"config":{}},"conditions":[],
            "actions":[{"type":"create_task","config":{"title":t}} for t in titles]}
def create_rule(name, trigger="deal_created", titles=("QA runtime task",)):
    return rpc("crm_mutate_automation",ORG,ADMIN,"create",None,None,Jsonb(automation_rule(name,trigger,titles)))["automation"]
def toggle_rule(rule, enabled):
    return rpc("crm_mutate_automation",ORG,ADMIN,"toggle",uuid.UUID(rule["id"]),rule["revision"],Jsonb({"enabled":enabled}))["automation"]
def history_rule(rule):
    return rpc("crm_read_automations",ORG,ADMIN,uuid.UUID(rule["id"]))
legacy_id=uid()
mutate("INSERT INTO public.automations(id,organization_id,name,trigger_type,trigger_config,conditions,actions,is_active) VALUES(%s,%s,'Legacy QA','deal_created','{}','[]',%s,true)",
    (legacy_id,ORG,Jsonb(automation_rule("Legacy")["actions"])))
check(rpc("crm_read_automations",ORG,ADMIN,legacy_id)["automation"]["runtime_state"]=="legacy","legacy definition preserved")
check(not rpc("crm_read_automations",ORG,ADMIN,legacy_id)["automation"]["enabled"],"legacy rule never enabled in runtime")
check(denied("crm_mutate_automation",ORG,SELLER,"create",None,None,Jsonb(automation_rule("Denied")),code="42501"),"seller cannot manage rules")
check(not rpc("crm_read_automations",ORG,SELLER,None)["can_manage"],"seller read only")
check(denied("crm_mutate_automation",ORG,ADMIN,"create",None,None,Jsonb({**automation_rule("Forged"),"execution_count":999})),"caller cannot set counters")
for invalid in (
    {**automation_rule("Unsupported"),"trigger":{"type":"time_based","config":{}}},
    {**automation_rule("Unsupported"),"actions":[{"type":"send_email","config":{"title":"QA"}}]},
    {**automation_rule("Unsupported"),"conditions":[{"field":"value"}]},
    {**automation_rule("Unsupported"),"actions":[{"type":"create_task","config":{"title":"QA"},"delay":5}]},
):
    check(denied("crm_mutate_automation",ORG,ADMIN,"create",None,None,Jsonb(invalid)),"unsupported definition rejected")
created_rule=create_rule("QA creation rule")
rule_id=uuid.UUID(created_rule["id"])
check(created_rule["runtime_state"]=="ready" and not created_rule["enabled"] and created_rule["execution_count"]==0,"new rule paused and empty")
paused_deal,_=make_deal(products=False)
check(query("SELECT count(*) FROM public.activities WHERE deal_id=%s AND source='automation'",(paused_deal,))[0]==0,"paused and legacy rules do not execute")
check(denied("crm_mutate_automation",OTHER,FOREIGN,"toggle",rule_id,created_rule["revision"],Jsonb({"enabled":True}),code="42501"),"foreign rule activation denied")
check(denied("crm_read_automations",OTHER,FOREIGN,rule_id,code="42501"),"foreign rule history denied")
active_rule=toggle_rule(created_rule,True)
check(active_rule["enabled"],"explicit activation")
check(denied("crm_mutate_automation",ORG,ADMIN,"toggle",rule_id,created_rule["revision"],Jsonb({"enabled":False})),"stale activation denied")
event_deal=uid()
def insert_runtime_deal(c,key,owner=SELLER,org=ORG):
    c.execute("INSERT INTO public.deals(id,organization_id,title,company,owner_id,stage,value) VALUES(%s,%s,'QA Runtime deal','QA company',%s,'negotiation',20)",(key,org,owner))
with connect() as c:
    c.execute("SET ROLE service_role")
    try:
        with c.transaction():
            insert_runtime_deal(c,event_deal)
            raise RuntimeError("synthetic parent rollback")
    except RuntimeError:
        pass
check(query("SELECT count(*) FROM crm_internal.automation_executions WHERE deal_id=%s",(event_deal,))[0]==0,"parent rollback clears execution receipts")
check(query("SELECT count(*) FROM public.activities WHERE deal_id=%s",(event_deal,))[0]==0,"parent rollback clears tasks")
with connect() as c:
    c.execute("SET ROLE service_role")
    insert_runtime_deal(c,event_deal)
check(query('SELECT count(*) FROM public.activities WHERE deal_id=%s AND organization_id=%s AND source=\'automation\' AND "assignedTo"=%s AND title=\'QA runtime task\'',(event_deal,ORG,str(SELLER)))[0]==1,"retried committed creation creates one scoped task")
execution=history_rule(active_rule)
check(execution["automation"]["execution_count"]==1 and execution["automation"]["success_count"]==1 and execution["history"][0]["action_count"]==1,"history derives counters from one receipt")
check(query("SELECT count(*) FROM crm_internal.automation_executions WHERE automation_id=%s",(legacy_id,))[0]==0,"legacy active flag does not trigger execution")
foreign_runtime,_=make_deal(owner=FOREIGN,org=OTHER,products=False)
check(query("SELECT count(*) FROM public.activities WHERE deal_id=%s AND source='automation'",(foreign_runtime,))[0]==0,"cross tenant event ignored")
moved_rule=toggle_rule(create_rule("QA movement rule","deal_moved",("QA move task",)),True)
moves=race(lambda:rpc("crm_update_deal_atomic",ORG,SELLER,event_deal,Jsonb({"stage":"qualification"})),
           lambda:rpc("crm_update_deal_atomic",ORG,SELLER,event_deal,Jsonb({"stage":"qualification"})))
check(all(x[0]=="ok" for x in moves),"concurrent same-stage requests finish")
check(query("SELECT count(*) FROM public.activities WHERE deal_id=%s AND title='QA move task'",(event_deal,))[0]==1,"same-stage retry does not duplicate task")
check(history_rule(moved_rule)["automation"]["execution_count"]==1,"one actual stage event")
rpc("crm_update_deal_atomic",ORG,SELLER,event_deal,Jsonb({"stage":"negotiation"}))
check(history_rule(moved_rule)["automation"]["execution_count"]==2,"new real transition has separate receipt")
failing_rule=toggle_rule(create_rule("QA rollback rule","deal_created",("QA first rollback task","QA second rollback task")),True)
inject("activities","INSERT",sql.SQL("NEW.title='QA second rollback task'"))
try:
    failed_deal,_=make_deal(products=False)
    failure=history_rule(failing_rule)
    check(failure["automation"]["failure_count"]==1 and failure["history"][0]["status"]=="failed" and failure["history"][0]["action_count"]==0,"failed run recorded")
    check(query("SELECT count(*) FROM public.activities WHERE deal_id=%s AND title IN ('QA first rollback task','QA second rollback task')",(failed_deal,))[0]==0,"all rule tasks roll back after partial failure")
    check(query("SELECT count(*) FROM public.activities WHERE deal_id=%s AND title='QA runtime task'",(failed_deal,))[0]==1,"failure does not undo another rule")
finally:
    uninject("activities")
unassigned=uid()
with connect() as c:
    c.execute("SET ROLE service_role")
    insert_runtime_deal(c,unassigned,owner=None)
check(history_rule(active_rule)["history"][0]["status"]=="skipped","missing owner records skipped")
check(query("SELECT count(*) FROM public.activities WHERE deal_id=%s AND source='automation'",(unassigned,))[0]==0,"skip creates no tasks")
paused_rule=toggle_rule(history_rule(active_rule)["automation"],False)
check(denied("crm_mutate_automation",ORG,ADMIN,"delete",rule_id,paused_rule["revision"],Jsonb({})),"executed rule history cannot delete")
fresh_rule=create_rule("QA empty rule")
check(rpc("crm_mutate_automation",ORG,ADMIN,"delete",uuid.UUID(fresh_rule["id"]),fresh_rule["revision"],Jsonb({}))["deleted"],"unused paused rule can delete")
check(query("SELECT NOT has_table_privilege('authenticated','public.automations','INSERT') AND NOT has_table_privilege('authenticated','crm_internal.automation_executions','SELECT')")[0],"raw rules and receipts protected")

# Advanced rules: AND conditions are checked against actual deal state;
# dueDays is a calendar due date, not delayed execution.
advanced_definition=automation_rule("QA advanced conditions")
advanced_definition["conditions"]=[
    {"field":"stage","operator":"equals","value":"negotiation","logic":"AND"},
    {"field":"value","operator":"greater_than","value":10,"logic":"AND"}]
advanced_definition["actions"]=[{"type":"create_task","config":{"title":"QA advanced task","priority":"high","dueDays":3}}]
advanced=rpc("crm_mutate_automation",ORG,ADMIN,"create",None,None,Jsonb(advanced_definition))["automation"]
advanced=toggle_rule(advanced,True)
advanced_id=uuid.UUID(advanced["id"])
matching=uid()
with connect() as conn:
    conn.execute("SET ROLE service_role")
    insert_runtime_deal(conn,matching)
check(query("""SELECT count(*) FROM public.activities WHERE deal_id=%s AND title='QA advanced task' AND priority='high' AND "dueDate"::date=(now() AT TIME ZONE 'America/Sao_Paulo')::date+3""",(matching,))[0]==1,"matching conditions create real prioritized task with future due date")
nonmatching=uid()
with connect() as conn:
    conn.execute("SET ROLE service_role")
    conn.execute("INSERT INTO public.deals(id,organization_id,title,company,owner_id,stage,value) VALUES(%s,%s,'QA nonmatch','QA',%s,'negotiation',5)",(nonmatching,ORG,SELLER))
check(query("SELECT count(*) FROM public.activities WHERE deal_id=%s AND title='QA advanced task'",(nonmatching,))[0]==0,"AND condition mismatch creates no activity")
check(any(h["status"]=="skipped" and h["reason"]=="condition_not_met" for h in history_rule(advanced)["history"]),"condition rejection has real skipped receipt")
check(history_rule(advanced)["automation"]["success_count"]==1,"successful and skipped counts remain distinct")
for bad_condition in (
    {"field":"stage","operator":"equals","value":"invalid","logic":"AND"},
    {"field":"value","operator":"greater_than","value":"10","logic":"AND"},
    {"field":"probability","operator":"equals","value":101,"logic":"AND"},
    {"field":"value","operator":"equals","value":10,"logic":"OR"},
    {"field":"owner_id","operator":"equals","value":"x","logic":"AND"},
):
    check(denied("crm_mutate_automation",ORG,ADMIN,"create",None,None,Jsonb({**advanced_definition,"conditions":[bad_condition]})),"invalid condition rejected")
for bad_config in ({"priority":"invalid"},{"dueDays":-1},{"dueDays":1.5},{"dueDays":366},{"dueDays":"3"}):
    check(denied("crm_mutate_automation",ORG,ADMIN,"create",None,None,Jsonb({**advanced_definition,"actions":[{"type":"create_task","config":{"title":"QA invalid",**bad_config}}]})),"invalid task configuration rejected")
advanced=toggle_rule(history_rule(advanced)["automation"],False)

# Daily schedule: real server date, explicit activation, no backfill and once-per-day receipts.
from datetime import timedelta
daily_def=automation_rule("QA recurring review")
daily_def["trigger"]={"type":"time_based","config":{"dailyAt":"00:00"}}
daily_def["conditions"]=[{"field":"value","operator":"equals","value":987654321,"logic":"AND"}]
daily_def["actions"]=[{"type":"create_task","config":{"title":"QA daily review","priority":"high","dueDays":1}}]
check(denied("crm_mutate_automation",ORG,ADMIN,"create",None,None,Jsonb({**daily_def,"conditions":[]})),"daily rule requires conditions")
check(denied("crm_mutate_automation",ORG,ADMIN,"create",None,None,Jsonb({**daily_def,"trigger":{"type":"time_based","config":{"dailyAt":"24:00"}}})),"invalid clock rejected")
daily=rpc("crm_mutate_automation",ORG,ADMIN,"create",None,None,Jsonb(daily_def))["automation"]
daily_id=uuid.UUID(daily["id"])
daily_deal=uid()
mutate("INSERT INTO public.deals(id,organization_id,title,company,owner_id,stage,value) VALUES(%s,%s,'QA scheduled deal','QA',%s,'qualification',987654321)",(daily_deal,ORG,SELLER))
check(rpc("crm_plan_scheduled_automations",ORG,ADMIN,25)["count"]==0,"paused daily rule not planned")
daily=toggle_rule(daily,True)
check(denied("crm_plan_scheduled_automations",ORG,SELLER,25,code="42501"),"seller cannot invoke scheduler")
plan=rpc("crm_plan_scheduled_automations",ORG,ADMIN,25)
day=query("SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date")[0]
check(plan["day"]==str(day) and plan["count"]==1 and plan["items"][0]["deal_id"]==str(daily_deal),"daily plan contains actual matching scoped deal")
check(rpc("crm_plan_scheduled_automations",OTHER,FOREIGN,25)["count"]==0,"foreign plan excludes daily rule")
check(denied("crm_execute_scheduled_automation",OTHER,FOREIGN,daily_id,daily_deal,day,daily["revision"],code="42501"),"foreign daily execution denied")
check(rpc("crm_execute_scheduled_automation",ORG,ADMIN,daily_id,daily_deal,day-timedelta(days=1),daily["revision"])["status"]=="deferred","past day cannot create task")
check(rpc("crm_execute_scheduled_automation",ORG,ADMIN,daily_id,daily_deal,day,"0"*64)["status"]=="deferred","stale schedule revision rejected")
scheduled_args=(ORG,ADMIN,daily_id,daily_deal,day,daily["revision"])
attempts=race(lambda:rpc("crm_execute_scheduled_automation",*scheduled_args),lambda:rpc("crm_execute_scheduled_automation",*scheduled_args))
check(all(x[0]=="ok" and x[1]["status"]=="success" for x in attempts),"concurrent daily invocation returns success receipt")
check(sum(not x[1]["replayed"] for x in attempts)==1 and len(set(x[1]["receipt_id"] for x in attempts))==1,"concurrent invocations share one receipt")
check(query("""SELECT count(*) FROM public.activities WHERE deal_id=%s AND title='QA daily review' AND priority='high' AND "dueDate"::date=%s+1""",(daily_deal,day))[0]==1,"scheduled actual task persisted once")
check(rpc("crm_plan_scheduled_automations",ORG,ADMIN,25)["count"]==0,"executed candidate no longer due today")
check(history_rule(daily)["history"][0]["scheduled_for"]==str(day),"history identifies scheduled day")
# Simulate a previous calendar day using the disposable DB only, keeping the task pending.
mutate("UPDATE crm_internal.automation_executions SET scheduled_for=%s WHERE automation_id=%s AND deal_id=%s",(day-timedelta(days=1),daily_id,daily_deal))
check(rpc("crm_execute_scheduled_automation",*scheduled_args)["reason"]=="pending_prior_task","prior unfinished daily task suppresses recurrence")
check(query("SELECT count(*) FROM public.activities WHERE deal_id=%s AND title='QA daily review'",(daily_deal,))[0]==1,"unfinished task not duplicated across dates")
daily=toggle_rule(history_rule(daily)["automation"],False)
check(rpc("crm_plan_scheduled_automations",ORG,ADMIN,25)["count"]==0,"pause suppresses later scheduled work")

# Explicit mail sender ingestion, using normalized identities and actual receipts.
mail_batch=Jsonb([{"email":"mail-ingest@example.invalid","name":"QA Sender"},{"email":"MAIL-INGEST@example.invalid","name":"QA Duplicate"}])
mail_race=race(lambda:rpc("crm_ingest_mail_senders",ORG,SELLER,mail_batch),lambda:rpc("crm_ingest_mail_senders",ORG,SELLER,mail_batch))
check(all(x[0]=="ok" and x[1]["processed"]==1 for x in mail_race),"concurrent ingestion normalizes duplicate senders")
check(sum(x[1]["created"] for x in mail_race)==1,"one suggestion for concurrent sync")
mail_id=query("SELECT id FROM public.contact_suggestions WHERE organization_id=%s AND email='mail-ingest@example.invalid'",(ORG,))[0]
check(rpc("crm_resolve_contact_suggestion",ORG,SELLER,mail_id,"ignore",None,None)["success"],"ignore provider suggestion")
check(rpc("crm_ingest_mail_senders",ORG,SELLER,mail_batch)["skipped"]==1,"reviewed suggestion not recreated")
check(query("SELECT status FROM public.contact_suggestions WHERE id=%s",(mail_id,))[0]=="rejected","review history unchanged")
check(rpc("crm_ingest_mail_senders",OTHER,FOREIGN,mail_batch)["created"]==1,"different tenant independent identity")
check(denied("crm_ingest_mail_senders",OTHER,SELLER,mail_batch,code="42501"),"foreign actor cannot ingest")
check(denied("crm_ingest_mail_senders",ORG,SELLER,Jsonb([{"email":"bad","name":"QA"}])),"invalid sender rejected")
check(denied("crm_ingest_mail_senders",ORG,SELLER,Jsonb([{"email":"extra@example.invalid","name":"QA","body":"forbidden"}])),"message contents not accepted")
mutate("INSERT INTO public.contact_blacklists(organization_id,email) VALUES(%s,'BLOCKED-INGEST@example.invalid')",(ORG,))
check(rpc("crm_ingest_mail_senders",ORG,SELLER,Jsonb([{"email":"blocked-ingest@example.invalid","name":"QA"}]))["skipped"]==1,"case-insensitive blacklist respected")
check(rpc("crm_ingest_mail_senders",ORG,SELLER,Jsonb([{"email":"ATOMIC-ACCOUNT@example.invalid","name":"QA"}]))["skipped"]==1,"existing contact not suggested")
inject("contact_suggestions","INSERT",sql.SQL("NEW.email='zz-mail-failure@example.invalid'"))
try:
    check(denied("crm_ingest_mail_senders",ORG,SELLER,Jsonb([{"email":"aa-mail-rollback@example.invalid","name":"QA"},{"email":"zz-mail-failure@example.invalid","name":"QA"}])),"batch write failure")
    check(query("SELECT count(*) FROM public.contact_suggestions WHERE organization_id=%s AND email='aa-mail-rollback@example.invalid'",(ORG,))[0]==0,"failed batch leaves no partial suggestion")
finally:
    uninject("contact_suggestions")

# Integration configuration is deliberately separate from live connectivity.
registration=uid()
legacy_key=uid()
legacy_webhook=uid()
mutate("INSERT INTO public.integrations(id,organization_id,name,provider,status,config_json) VALUES(%s,%s,'QA provider','qa','connected',%s)",(registration,ORG,Jsonb({"synthetic_secret":"not projected"})))
mutate("INSERT INTO public.api_keys(id,organization_id,name,token_prefix,status) VALUES(%s,%s,'QA legacy key','synthetic-prefix','active')",(legacy_key,ORG))
mutate("INSERT INTO public.webhooks(id,organization_id,url,events,status) VALUES(%s,%s,'https://legacy.example.invalid/path',ARRAY['deal.created'],'active')",(legacy_webhook,ORG))
def registration_rpc(kind,mode,key,fields=None,actor=ADMIN,org=ORG):
    return rpc("crm_manage_integration_registration",org,actor,kind,mode,key,Jsonb(fields or {}))
check(denied("crm_manage_integration_registration",ORG,SELLER,"integration","disconnect",registration,Jsonb({"expected_status":"connected"}),code="42501"),"integration management admin only")
check(denied("crm_manage_integration_registration",OTHER,FOREIGN,"integration","disconnect",registration,Jsonb({"expected_status":"connected"})),"foreign integration denied")
check(registration_rpc("integration","disconnect",registration,{"expected_status":"connected"})["status"]=="disconnected","disconnection metadata committed")
check(denied("crm_manage_integration_registration",ORG,ADMIN,"integration","disconnect",registration,Jsonb({"expected_status":"connected"})),"stale status cannot report success")
check(denied("crm_manage_integration_registration",ORG,ADMIN,"integration","connect",registration,Jsonb({})),"no fabricated connect")
check(registration_rpc("api_key","revoke",legacy_key)["status"]=="revoked","legacy key revocation record confirmed")
check(query("SELECT token_prefix FROM public.api_keys WHERE id=%s",(legacy_key,))[0]=="synthetic-prefix","legacy key record preserved")
check(denied("crm_manage_integration_registration",ORG,ADMIN,"api_key","create",None,Jsonb({})),"no invented credential")
check(denied("crm_manage_integration_registration",ORG,ADMIN,"api_key","delete",legacy_key,Jsonb({})),"legacy key history preserved")
webhook_fields={"url":"https://qa.example.invalid/hook","events":["deal.created"]}
check(denied("crm_manage_integration_registration",ORG,ADMIN,"webhook","create_draft",None,Jsonb({**webhook_fields,"status":"active"})),"cannot activate via draft")
check(denied("crm_manage_integration_registration",ORG,ADMIN,"webhook","create_draft",None,Jsonb({"url":"https://qa.example.invalid/?secret=synthetic","events":["deal.created"]})),"credential query rejected")
check(denied("crm_manage_integration_registration",ORG,ADMIN,"webhook","create_draft",None,Jsonb({"url":"https://qa.example.invalid/hook","events":["unsupported"]})),"unsupported event rejected")
draft_receipts=race(lambda:registration_rpc("webhook","create_draft",None,webhook_fields),lambda:registration_rpc("webhook","create_draft",None,webhook_fields))
check(sum(x[0]=="ok" for x in draft_receipts)==1,"concurrent duplicate webhook blocked")
webhook_id=uuid.UUID(next(x[1]["id"] for x in draft_receipts if x[0]=="ok"))
check(query("SELECT status,configuration_version,last_triggered FROM public.webhooks WHERE id=%s",(webhook_id,))==("inactive",1,None),"webhook stored as undelivered draft")
check(registration_rpc("webhook","pause",legacy_webhook)["status"]=="inactive","legacy webhook pause confirmed")
check(denied("crm_manage_integration_registration",ORG,ADMIN,"webhook","delete_draft",legacy_webhook,Jsonb({})),"legacy webhook cannot delete")
check(denied("crm_manage_integration_registration",OTHER,FOREIGN,"webhook","delete_draft",webhook_id,Jsonb({})),"foreign draft cannot delete")
check(registration_rpc("webhook","delete_draft",webhook_id)["status"]=="deleted","new unused draft removal confirmed")
check(query("SELECT count(*) FROM public.webhooks WHERE id=%s",(webhook_id,))[0]==0,"draft removed")
for table in ("integrations","api_keys","webhooks"):
    check(query("SELECT NOT has_table_privilege('authenticated',%s,'SELECT') AND NOT has_table_privilege('authenticated',%s,'UPDATE')",('public.'+table,'public.'+table))[0],"raw registration table denied "+table)

# Service Desk: exact historical module plus the current canonical extension.
sd_contract,sd_other_contract,sd_asset,sd_other_account,sd_expired=uid(),uid(),uid(),uid(),uid()
mutate("INSERT INTO public.accounts(id,organization_id,name) VALUES(%s,%s,'QA separate customer')",(sd_other_account,ORG))
mutate("INSERT INTO public.service_contracts(id,organization_id,account_id,title,status) VALUES(%s,%s,%s,'QA Support','active')",(sd_contract,ORG,acc_id))
mutate("INSERT INTO public.service_contracts(id,organization_id,account_id,title,status) VALUES(%s,%s,%s,'QA Other tenant','active')",(sd_other_contract,OTHER,foreign_account))
mutate("INSERT INTO public.service_contracts(id,organization_id,account_id,title,status,end_date) VALUES(%s,%s,%s,'QA Expired','active',current_date-1)",(sd_expired,ORG,acc_id))
mutate("INSERT INTO public.customer_assets(id,organization_id,account_id,service_contract_id,manufacturer,name_model,serial_number_or_key) VALUES(%s,%s,%s,%s,'QA','QA Asset','synthetic-private-license')",(sd_asset,ORG,acc_id,sd_contract))
def sql_denied(stmt,args):
    try:
        mutate(stmt,args)
    except psycopg.Error:
        return True
    return False
check(sql_denied("INSERT INTO public.service_contracts(organization_id,account_id,title) VALUES(%s,%s,'Foreign account')",(ORG,foreign_account)),"post-sales foreign contract account denied")
check(sql_denied("INSERT INTO public.customer_assets(organization_id,account_id,service_contract_id,manufacturer,name_model) VALUES(%s,%s,%s,'QA','Forged')",(ORG,acc_id,sd_other_contract)),"post-sales foreign asset contract denied")
check(sql_denied("UPDATE public.customer_assets SET account_id=%s WHERE id=%s",(sd_other_account,sd_asset)),"asset identity preserved")
check(sql_denied("DELETE FROM public.service_contracts WHERE id=%s",(sd_contract,)),"contract with asset history cannot delete")
ctx=rpc("crm_sd_account_context_v2",SUPPORT,ORG,acc_id)
check(ctx["account_id"]==str(acc_id) and any(c["id"]==str(sd_contract) and c["eligible"] for c in ctx["contracts"]),"service contract context eligible")
check(any(c["id"]==str(sd_expired) and not c["eligible"] for c in ctx["contracts"]),"expired contract excluded from new ticket")
check(ctx["assets"][0]["id"]==str(sd_asset) and "synthetic-private-license" not in json.dumps(ctx),"asset context without private license")
check(denied("crm_sd_account_context_v2",SUPPORT,ORG,foreign_account,code="42501"),"foreign customer context denied")
check(denied("crm_sd_workspace_v2",SELLER,ORG,code="42501"),"seller cannot enter service desk")
calendar=rpc("crm_sd_create_sla_calendar_v1",ADMIN,ORG,"QA calendar","America/Sao_Paulo","business_hours",[1,2,3,4,5],540,1080,[])
rpc("crm_sd_create_sla_rule_v1",ADMIN,ORG,sd_contract,uuid.UUID(str(calendar)),"high",60,120,480)
sd=rpc("crm_sd_create_ticket_v1",SUPPORT,ORG,acc_id,sd_contract,"QA ticket","QA description","high")
sd_id=uuid.UUID(sd["id"])
check(sd["sla_configured"],"actual ticket uses versioned SLA")
check(denied("crm_sd_create_ticket_v1",SUPPORT,ORG,acc_id,sd_expired,"QA expired",None,"high"),"expired contract cannot open ticket")
check(denied("crm_sd_create_ticket_v1",SUPPORT,ORG,acc_id,sd_other_contract,"QA wrong contract",None,"high"),"foreign contract cannot open ticket")
workspace=rpc("crm_sd_workspace_v2",SUPPORT,ORG)
check(workspace["ticket_count"]==len(workspace["tickets"]) and workspace["account_count"]==len(workspace["accounts"]),"workspace has explicit complete counts")
check(any(t["id"]==str(sd_id) for t in workspace["tickets"]),"created ticket listed")
check(not any(t["id"]==str(sd_id) for t in rpc("crm_sd_workspace_v2",FOREIGN,OTHER)["tickets"]),"foreign workspace excludes ticket")
check(denied("crm_sd_ticket_detail_v2",FOREIGN,OTHER,sd_id,code="42501"),"foreign detail rejected")
check(denied("crm_sd_assign_ticket_v2",SUPPORT,ORG,sd_id,None,ADMIN,code="42501"),"support cannot assign another user")
claims=race(lambda:rpc("crm_sd_assign_ticket_v2",SUPPORT,ORG,sd_id,None,SUPPORT),
            lambda:rpc("crm_sd_assign_ticket_v2",SUPPORT,ORG,sd_id,None,SUPPORT))
check(sum(x[0]=="ok" for x in claims)==1,"concurrent assignment CAS has one winner")
check(denied("crm_sd_assign_ticket_v2",ADMIN,ORG,sd_id,SUPPORT,FOREIGN,code="42501"),"cross-tenant assignee denied")
check(denied("crm_sd_assign_ticket_v2",ADMIN,ORG,sd_id,SUPPORT,SELLER,code="42501"),"ineligible commercial assignee denied")
check(rpc("crm_sd_assign_ticket_v2",ADMIN,ORG,sd_id,SUPPORT,ADMIN)["assignee_id"]==str(ADMIN),"manager assignment receipt")
rpc("crm_sd_transition_ticket_v1",ADMIN,ORG,sd_id,"new","in_progress")
comment=rpc("crm_sd_add_comment_v1",ADMIN,ORG,sd_id,"QA investigation","internal")
work=rpc("crm_sd_record_time_v1",ADMIN,ORG,sd_id,25,"QA diagnostic work")
check(comment["ticket_id"]==str(sd_id) and work["minutes"]==25,"existing writes return scoped history receipts")
def publish_article(account,visibility="tenant"):
    article=rpc("crm_sd_create_knowledge_v1",ADMIN,ORG,account,"QA article "+str(uid()),"QA article text",visibility)
    aid=uuid.UUID(article["id"])
    rpc("crm_sd_transition_knowledge_v1",ADMIN,ORG,aid,1,"in_review")
    rpc("crm_sd_transition_knowledge_v1",ADMIN,ORG,aid,2,"published")
    return aid
sd_article=publish_article(acc_id)
sd_private=publish_article(acc_id,"private")
sd_other_article=publish_article(sd_other_account)
check(denied("crm_sd_link_knowledge_v1",ADMIN,ORG,sd_id,sd_other_article,code="42501"),"cannot link another customer's knowledge")
check(denied("crm_sd_link_knowledge_v1",SUPPORT,ORG,sd_id,sd_private,code="42501"),"private article not exposed to support")
rpc("crm_sd_link_knowledge_v1",ADMIN,ORG,sd_id,sd_article)
rpc("crm_sd_link_knowledge_v1",ADMIN,ORG,sd_id,sd_article)
check(query("SELECT count(*) FROM service_desk.ticket_knowledge WHERE ticket_id=%s",(sd_id,))[0]==1,"knowledge link idempotent")
snapshot=rpc("crm_sd_ticket_detail_v2",SUPPORT,ORG,sd_id)
check(snapshot["status"]=="in_progress" and snapshot["assignee_id"]==str(ADMIN) and snapshot["total_minutes"]==25 and snapshot["sla"] is not None,"ticket detail reflects committed state and target")
check(snapshot["comments"][0]["body"]=="QA investigation" and snapshot["time_entries"][0]["description"]=="QA diagnostic work","history content readback")
check(any(a["id"]==str(sd_article) and a["linked"] for a in snapshot["knowledge"]) and not any(a["id"] in (str(sd_private),str(sd_other_article)) for a in snapshot["knowledge"]),"knowledge projection is scoped")
check(sum(e["event_type"]=="knowledge_linked" for e in snapshot["events"])==1,"one history event for repeated article link")
check(query("SELECT count(*) FROM service_desk.ticket_events WHERE ticket_id=%s AND event_type='assignment_changed'",(sd_id,))[0]==2,"assignment audit trail persisted")
mutate("UPDATE public.profiles SET status='inactive' WHERE id=%s",(SUPPORT,))
try:
    check(denied("crm_sd_ticket_detail_v2",SUPPORT,ORG,sd_id,code="42501"),"revoked support actor denied")
    check(rpc("crm_sd_transition_ticket_v1",ADMIN,ORG,sd_id,"in_progress","resolved")["status"]=="resolved","historic requester departure does not block ticket")
finally:
    mutate("UPDATE public.profiles SET status='active' WHERE id=%s",(SUPPORT,))
check(sql_denied("UPDATE service_desk.tickets SET account_id=%s WHERE id=%s",(sd_other_account,sd_id)),"historical ticket customer immutable")
check(query("SELECT NOT has_table_privilege('authenticated','public.customer_assets','UPDATE') AND NOT has_table_privilege('authenticated','public.service_contracts','INSERT')")[0],"direct post-sales mutation denied")

# Reporting scope and one bounded product snapshot: closed amounts are the
# canonical deal values; optional items are never presented as sold.
report_deal,_=make_deal(owner=SELLER,products=False)
report_admin_deal,_=make_deal(owner=ADMIN,products=False)
report_foreign,_=make_deal(owner=FOREIGN,org=OTHER,products=False)
mutate("INSERT INTO public.deal_products(organization_id,deal_id,name,quantity,unit_price,is_optional) VALUES(%s,%s,'QA actual line',2,10,false),(%s,%s,'QA optional line',2,100,true)",(ORG,report_deal,ORG,report_deal))
admin_report=rpc("crm_reporting_snapshot",ORG,ADMIN,True)
seller_report=rpc("crm_reporting_snapshot",ORG,SELLER,True)
support_report=rpc("crm_reporting_snapshot",ORG,SUPPORT,False)
check(admin_report["count"]==len(admin_report["deals"]) and admin_report["scope"]=="tenant","complete reporting receipt")
check(all(row["organization_id"]==str(ORG) for row in admin_report["deals"]),"report same tenant")
check(not any(row["id"]==str(report_foreign) for row in admin_report["deals"]),"foreign report excluded")
check(seller_report["scope"]=="own" and all(row["owner_id"]==str(SELLER) for row in seller_report["deals"]),"seller cannot report colleagues")
check(any(row["id"]==str(report_admin_deal) for row in admin_report["deals"]) and not any(row["id"]==str(report_admin_deal) for row in seller_report["deals"]),"admin and seller differ by ownership")
check(support_report["scope"]=="own" and all(row["owner_id"]==str(SUPPORT) for row in support_report["deals"]),"support mirrors pipeline scope")
reported=next(row for row in seller_report["deals"] if row["id"]==str(report_deal))
check([item["name"] for item in reported["deal_products"]]==["QA actual line"],"optional line excluded from report")
check(seller_report["product_count"]==sum(len(row["deal_products"]) for row in seller_report["deals"]),"complete scoped line count")
brief=rpc("crm_reporting_snapshot",ORG,SELLER,False)
check(brief["product_count"]==0 and all(not row["deal_products"] for row in brief["deals"]),"dashboard omits product detail")
check(denied("crm_reporting_snapshot",OTHER,SELLER,True,code="42501"),"forged report tenant rejected")
check(denied("crm_reporting_snapshot",ORG,SELLER,True,role="authenticated",code="42501"),"browser cannot invoke privileged snapshot")

# Commercial recommendations are real, explicit, local and idempotent.
rec_deal,_=make_deal(owner=SELLER,products=False)
rec_other,_=make_deal(owner=ADMIN,products=False)
mutate("UPDATE public.deals SET days_in_stage=20,expected_close_date=current_date+10 WHERE id IN (%s,%s)",(rec_deal,rec_other))
# Earlier runtime tests enabled automation rules. Remove pending synthetic
# tasks on these specific test deals, not the global automation/history data.
mutate("UPDATE public.activities SET status='completed' WHERE deal_id IN (%s,%s)",(rec_deal,rec_other))
legacy_rec=uid()
mutate("INSERT INTO public.ai_activity_suggestions(id,organization_id,deal_id,title,type,status,expires_at) VALUES(%s,%s,%s,'Legacy suggestion','task','pending',now()+interval '1 day')",(legacy_rec,ORG,rec_deal))
before=rpc("crm_activity_recommendations",ORG,SELLER,rec_deal,False)
check(before["count"]==0 and before["created"]==0,"read never creates suggestions or exposes legacy")
check(denied("crm_activity_recommendations",ORG,SELLER,rec_other,True,code="42501"),"seller cannot generate for other owner")
results=race(lambda:rpc("crm_activity_recommendations",ORG,SELLER,rec_deal,True),lambda:rpc("crm_activity_recommendations",ORG,SELLER,rec_deal,True))
check(all(x[0]=="ok" for x in results) and sum(x[1]["created"] for x in results)==1,"concurrent recommendation generates once")
rec=rpc("crm_activity_recommendations",ORG,SELLER,rec_deal,False)["suggestions"][0]
rec_id=uuid.UUID(rec["id"])
check(rec["rule_code"]=="stagnant_stage" and rec["deal_id"]==str(rec_deal),"recommendation has factual rule provenance")
check(denied("crm_resolve_activity_recommendation",ORG,SELLER,legacy_rec,"accept",code="42501"),"legacy suggestion cannot create activity")
check(denied("crm_resolve_activity_recommendation",OTHER,FOREIGN,rec_id,"accept",code="42501"),"foreign suggestion denied")
inject("ai_activity_suggestions","UPDATE",sql.SQL("NEW.status='accepted'"))
try:
    check(denied("crm_resolve_activity_recommendation",ORG,SELLER,rec_id,"accept"),"accept receipt failure")
    check(query("SELECT count(*) FROM public.activities WHERE deal_id=%s AND source='ai_suggestion'",(rec_deal,))[0]==0,"activity rollback with receipt failure")
finally:
    uninject("ai_activity_suggestions")
accepted=race(lambda:rpc("crm_resolve_activity_recommendation",ORG,SELLER,rec_id,"accept"),lambda:rpc("crm_resolve_activity_recommendation",ORG,SELLER,rec_id,"accept"))
check(all(x[0]=="ok" for x in accepted) and len({x[1]["activity_id"] for x in accepted})==1,"parallel acceptance one real activity")
check(query('SELECT count(*) FROM public.activities WHERE deal_id=%s AND source=\'ai_suggestion\' AND "assignedTo"=%s',(rec_deal,str(SELLER)))[0]==1,"task assigned to actual deal owner")
check(rpc("crm_activity_recommendations",ORG,SELLER,rec_deal,True)["created"]==0,"accepted recommendation not recreated")
check(denied("crm_resolve_activity_recommendation",ORG,SELLER,rec_id,"dismiss"),"cannot discard accepted history")
admin_rec=rpc("crm_activity_recommendations",ORG,ADMIN,rec_other,True)["suggestions"][0]
admin_rec_id=uuid.UUID(admin_rec["id"])
check(denied("crm_resolve_activity_recommendation",ORG,SELLER,admin_rec_id,"accept",code="42501"),"other seller activity denied")
check(rpc("crm_resolve_activity_recommendation",ORG,ADMIN,admin_rec_id,"dismiss")["status"]=="dismissed","dismiss confirmed")
check(rpc("crm_activity_recommendations",ORG,ADMIN,rec_other,True)["created"]==0,"same day dismissed recommendation not recreated")
check(query("SELECT count(*) FROM public.ai_activity_suggestions WHERE id=%s",(legacy_rec,))[0]==1,"legacy row preserved")
proposal_context=rpc("crm_proposal_ai_context",ORG,SELLER,report_deal)
check(proposal_context["count"]==2 and all(set(item)=={"name","quantity","optional"} for item in proposal_context["products"]),"proposal context is minimal and includes optional products")
check(denied("crm_proposal_ai_context",OTHER,SELLER,report_deal,code="42501"),"proposal context rejects foreign tenant")
check(denied("crm_proposal_ai_context",ORG,SELLER,report_deal,role="authenticated",code="42501"),"browser cannot invoke privileged context")
# Operational SLA assessment uses persisted deadlines, not invented completion.
sla_calendar=uuid.UUID(str(rpc("crm_sd_create_sla_calendar_v1",ADMIN,ORG,"QA SLA review calendar","UTC","24x7",[1,2,3,4,5,6,7],0,1440,[])))
rpc("crm_sd_create_sla_rule_v1",ADMIN,ORG,sd_contract,sla_calendar,"urgent",0,0,0)
review_ticket=uuid.UUID(rpc("crm_sd_create_ticket_v1",ADMIN,ORG,acc_id,sd_contract,"QA SLA overdue",None,"urgent")["id"])
review=rpc("crm_sd_ticket_detail_v2",ADMIN,ORG,review_ticket)["sla_review"]
check(review["needs_attention"] and all(review[k]["state"]=="overdue" for k in ("first_response","update","resolution")),"elapsed SLA targets without evidence require attention")
# Escalation stores one historical review item per original milestone.
from datetime import datetime
check(denied("crm_sd_plan_escalations",ORG,SUPPORT,ADMIN,25,code="42501"),"support cannot schedule managerial escalation")
check(denied("crm_sd_plan_escalations",ORG,ADMIN,FOREIGN,25,code="42501"),"cross tenant supervisor denied")
check(denied("crm_sd_plan_escalations",ORG,ADMIN,SELLER,25,code="42501"),"recipient must have management role")
plan=rpc("crm_sd_plan_escalations",ORG,ADMIN,ADMIN,100)
candidates=[i for i in plan["items"] if i["ticket_id"]==str(review_ticket)]
check(len(candidates)==3,"actual expired milestones independently eligible")
check(not any(i["ticket_id"]==str(review_ticket) for i in rpc("crm_sd_plan_escalations",OTHER,FOREIGN,FOREIGN,100)["items"]),"tenant scoped escalation plan")
first=next(i for i in candidates if i["milestone"]=="first_response")
deadline=datetime.fromisoformat(first["due_at"])
args=(ORG,ADMIN,ADMIN,review_ticket,"first_response",deadline)
check(denied("crm_sd_execute_escalation",OTHER,FOREIGN,FOREIGN,review_ticket,"first_response",deadline,code="42501"),"foreign execution denied")
check(rpc("crm_sd_execute_escalation",ORG,ADMIN,ADMIN,review_ticket,"first_response",deadline+timedelta(seconds=1))["status"]=="deferred","forged target does not escalate")
race_escalation=race(lambda:rpc("crm_sd_execute_escalation",*args),lambda:rpc("crm_sd_execute_escalation",*args))
check(all(x[0]=="ok" and x[1]["status"]=="recorded" for x in race_escalation),"concurrent escalation returns recorded receipt")
check(sum(not x[1]["replayed"] for x in race_escalation)==1 and len(set(x[1]["id"] for x in race_escalation))==1,"concurrent escalation creates one receipt")
eid=uuid.UUID(race_escalation[0][1]["id"])
check(query("SELECT count(*) FROM service_desk.ticket_events WHERE ticket_id=%s AND event_type='sla_escalated'",(review_ticket,))[0]==1,"one escalation event")
check(not any(i["ticket_id"]==str(review_ticket) and i["milestone"]=="first_response" for i in rpc("crm_sd_plan_escalations",ORG,ADMIN,ADMIN,100)["items"]),"planned milestone suppressed after recording")
check(any(t["id"]==str(review_ticket) and t["escalations_pending"]==1 for t in rpc("crm_sd_workspace_v2",ADMIN,ORG)["tickets"]),"workspace exposes actual pending escalation")
check(denied("crm_sd_acknowledge_escalation",ORG,SUPPORT,review_ticket,eid,code="42501"),"support cannot acknowledge")
check(denied("crm_sd_acknowledge_escalation",OTHER,FOREIGN,review_ticket,eid,code="42501"),"foreign acknowledgement denied")
check(denied("crm_sd_acknowledge_escalation",ORG,ADMIN,review_ticket,eid,role="authenticated",code="42501"),"browser cannot invoke privileged acknowledgement")
acks=race(lambda:rpc("crm_sd_acknowledge_escalation",ORG,ADMIN,review_ticket,eid),lambda:rpc("crm_sd_acknowledge_escalation",ORG,ADMIN,review_ticket,eid))
check(all(x[0]=="ok" for x in acks) and sum(not x[1]["replayed"] for x in acks)==1,"acknowledgement is idempotent")
check(query("SELECT count(*) FROM service_desk.ticket_events WHERE ticket_id=%s AND event_type='sla_escalation_acknowledged'",(review_ticket,))[0]==1,"one acknowledgement event")
esc_detail=rpc("crm_sd_ticket_detail_v2",SUPPORT,ORG,review_ticket)
check(esc_detail["escalations"][0]["acknowledged_by"]==str(ADMIN) and esc_detail["status"]=="new" and esc_detail["sla_review"]["first_response"]["state"]=="overdue","acknowledgement does not change ticket or SLA")
check(query("SELECT NOT has_table_privilege('authenticated','service_desk.sla_escalations','SELECT') AND NOT has_table_privilege('service_role','service_desk.sla_escalations','DELETE')")[0],"private escalation history protected")

rpc("crm_sd_add_comment_v1",ADMIN,ORG,review_ticket,"Internal note only","internal")
check(rpc("crm_sd_ticket_detail_v2",ADMIN,ORG,review_ticket)["sla_review"]["first_response"]["state"]=="overdue","internal notes do not count as public communication")
rpc("crm_sd_add_comment_v1",ADMIN,ORG,review_ticket,"First public note","public")
rpc("crm_sd_add_comment_v1",ADMIN,ORG,review_ticket,"Second public note","public")
review=rpc("crm_sd_ticket_detail_v2",ADMIN,ORG,review_ticket)["sla_review"]
check(review["first_response"]["state"]=="recorded_late" and review["update"]["state"]=="recorded_late","public communications reflect actual stored timestamps")
rpc("crm_sd_transition_ticket_v1",ADMIN,ORG,review_ticket,"new","resolved")
check(rpc("crm_sd_ticket_detail_v2",ADMIN,ORG,review_ticket)["sla_review"]["resolution"]["state"]=="recorded_late","resolution comes from actual status event")
rpc("crm_sd_transition_ticket_v1",ADMIN,ORG,review_ticket,"resolved","reopened")
review=rpc("crm_sd_ticket_detail_v2",ADMIN,ORG,review_ticket)["sla_review"]
check(all(review[k]["state"]=="review_required" for k in ("first_response","update","resolution")),"reopening requires manual SLA review")
check(not any(i["ticket_id"]==str(review_ticket) for i in rpc("crm_sd_plan_escalations",ORG,ADMIN,ADMIN,100)["items"]),"reopened tickets not automatically escalated")
resolution=next(i for i in candidates if i["milestone"]=="resolution")
check(rpc("crm_sd_execute_escalation",ORG,ADMIN,ADMIN,review_ticket,"resolution",datetime.fromisoformat(resolution["due_at"]))["status"]=="deferred","stale escalation candidate rechecked after reopening")
check(any(t["id"]==str(review_ticket) and t["sla_review"]["needs_attention"] for t in rpc("crm_sd_workspace_v2",ADMIN,ORG)["tickets"]),"workspace exposes actual SLA review flag")
check(not any(t["id"]==str(review_ticket) for t in rpc("crm_sd_workspace_v2",FOREIGN,OTHER)["tickets"]),"SLA list excludes other tenant")
rpc("crm_sd_create_sla_rule_v1",ADMIN,ORG,sd_contract,sla_calendar,"normal",60,120,180)
timely_ticket=uuid.UUID(rpc("crm_sd_create_ticket_v1",ADMIN,ORG,acc_id,sd_contract,"QA SLA timely",None,"normal")["id"])
check(rpc("crm_sd_ticket_detail_v2",ADMIN,ORG,timely_ticket)["sla_review"]["first_response"]["state"]=="pending","future target pending")
rpc("crm_sd_add_comment_v1",ADMIN,ORG,timely_ticket,"On-time public note","public")
check(rpc("crm_sd_ticket_detail_v2",ADMIN,ORG,timely_ticket)["sla_review"]["first_response"]["state"]=="recorded_on_time","timely public evidence recognized")
rpc("crm_sd_transition_ticket_v1",ADMIN,ORG,timely_ticket,"new","waiting_customer")
check(rpc("crm_sd_ticket_detail_v2",ADMIN,ORG,timely_ticket)["sla_review"]["first_response"]["state"]=="review_required","waiting cannot silently alter contractual deadline")
no_sla=uuid.UUID(rpc("crm_sd_create_ticket_v1",ADMIN,ORG,acc_id,None,"QA no SLA",None,"normal")["id"])
check(rpc("crm_sd_ticket_detail_v2",ADMIN,ORG,no_sla)["sla_review"] is None,"missing SLA never fabricated")
# Attachment metadata is immutable and replay-safe; Storage bytes are tested by browser QA.
attachment_path="service-desk/"+str(ORG)+"/"+str(timely_ticket)+"/"+str(uid())+".txt"
attachment_args=(ADMIN,ORG,timely_ticket,attachment_path,"qa.txt","text/plain",16)
attachment_receipts=race(lambda:rpc("crm_sd_register_attachment_v1",*attachment_args),lambda:rpc("crm_sd_register_attachment_v1",*attachment_args))
check(all(x[0]=="ok" for x in attachment_receipts),"concurrent attachment registration accepts exact retry")
first_attachment=rpc("crm_sd_register_attachment_v1",*attachment_args)
check(first_attachment["replayed"] and query("SELECT count(*) FROM service_desk.ticket_attachments WHERE object_key=%s",(attachment_path,))[0]==1,"attachment replay preserves one metadata row")
check(query("SELECT count(*) FROM service_desk.ticket_events WHERE ticket_id=%s AND event_type='attachment_registered'",(timely_ticket,))[0]==1,"attachment replay preserves one history event")
check(denied("crm_sd_register_attachment_v1",ADMIN,ORG,timely_ticket,attachment_path,"other.txt","text/plain",16),"conflicting metadata rejected")
check(denied("crm_sd_register_attachment_v1",ADMIN,ORG,timely_ticket,attachment_path,"qa.pdf","application/pdf",16),"mismatched MIME extension rejected")
check(denied("crm_sd_register_attachment_v1",FOREIGN,OTHER,timely_ticket,attachment_path,"qa.txt","text/plain",16,code="42501"),"foreign registration rejected")
check(denied("crm_sd_attachment_path_v1",FOREIGN,OTHER,uuid.UUID(first_attachment["id"]),code="42501"),"foreign download rejected")
# Canonical pipeline migration: real rollback, authorization and races.
mutate("GRANT SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.app_settings,public.pipeline_stages TO authenticated")
legacy_stage=uid()
mutate("INSERT INTO public.pipeline_stages(id,organization_id,name,order_index) VALUES(%s,%s,'Legacy fixture',0)",(legacy_stage,ORG))
with connect() as c:
    c.execute((ROOT / "supabase/migrations/20261201170512_crm_pipeline_configuration.sql").read_text(encoding="utf-8"))
order0=["qualification","proposal","negotiation","won","lost"]
order1=["proposal","qualification","negotiation","won","lost"]
order2=["negotiation","qualification","proposal","won","lost"]
initial=rpc("crm_read_pipeline_order",ORG,ADMIN)
check(initial=={"success":True,"order":order0,"revision":None,"can_manage":True},"pipeline default is explicit")
check(not rpc("crm_read_pipeline_order",ORG,SELLER)["can_manage"],"seller reads without write entitlement")
check(denied("crm_read_pipeline_order",ORG,FOREIGN,code="42501"),"foreign pipeline read denied")
check(denied("crm_save_pipeline_order",ORG,SELLER,None,Jsonb(order1),code="42501"),"seller pipeline write denied")
check(denied("crm_save_pipeline_order",ORG,ADMIN,None,Jsonb(order1),role="authenticated",code="42501"),"browser cannot invoke privileged pipeline RPC")
check(denied("crm_save_pipeline_order",ORG,ADMIN,None,Jsonb(["won"]*5),code="22023"),"invalid pipeline permutation rejected")
check(query("SELECT NOT has_table_privilege('authenticated','public.app_settings','UPDATE') AND NOT has_table_privilege('authenticated','public.pipeline_stages','DELETE')")[0],"pipeline direct writes revoked")
first=race(lambda:rpc("crm_save_pipeline_order",ORG,ADMIN,None,Jsonb(order1)),lambda:rpc("crm_save_pipeline_order",ORG,ADMIN,None,Jsonb(order2)))
check(sum(x[0]=="ok" for x in first)==1 and sum(x==("error","40001") for x in first)==1,"first pipeline writers conflict safely")
receipt=rpc("crm_read_pipeline_order",ORG,ADMIN)
revision=uuid.UUID(receipt["revision"])
check(receipt["order"] in (order1,order2),"pipeline order persists")
check(denied("crm_save_pipeline_order",ORG,ADMIN,None,Jsonb(order0),code="40001"),"stale first-write revision rejected")
inject("app_settings","UPDATE",sql.SQL("NEW.key='pipeline_order_v1'"))
check(denied("crm_save_pipeline_order",ORG,ADMIN,revision,Jsonb(order0)),"pipeline update failure returned")
uninject("app_settings")
check(rpc("crm_read_pipeline_order",ORG,ADMIN)==receipt,"pipeline failure preserves prior revision")
second=race(lambda:rpc("crm_save_pipeline_order",ORG,ADMIN,revision,Jsonb(order0)),lambda:rpc("crm_save_pipeline_order",ORG,ADMIN,revision,Jsonb(order1)))
check(sum(x[0]=="ok" for x in second)==1 and sum(x==("error","40001") for x in second)==1,"concurrent updates use expected revision")
check(rpc("crm_read_pipeline_order",OTHER,FOREIGN)["revision"] is None,"pipeline tenant isolation")
check(query("SELECT name FROM public.pipeline_stages WHERE id=%s",(legacy_stage,))[0]=="Legacy fixture","legacy stage preserved")
# Account aggregate optimistic concurrency; apply exact versioned SQL on disposable DB only.
with connect() as c:
    c.execute("GRANT TRUNCATE, REFERENCES, TRIGGER ON public.audit_logs TO authenticated")
    c.execute("INSERT INTO public.audit_logs(organization_id,user_name,action,category) VALUES(%s,'QA','qa.audit.preserve','security')",(ORG,))
    c.execute((ROOT / "supabase/migrations/20261201191102_crm_account_integrity.sql").read_text(encoding="utf-8"))
for role in ("anon","authenticated"):
    for privilege in ("INSERT","UPDATE","DELETE","TRUNCATE","REFERENCES","TRIGGER"):
        check(not query("SELECT has_table_privilege(%s,'public.audit_logs',%s)",(role,privilege))[0],"audit direct privilege denied "+role+" "+privilege)
check(query("SELECT has_table_privilege('service_role','public.audit_logs','INSERT')")[0],"audit service insert retained")
check(query("SELECT count(*) FROM public.audit_logs WHERE action='qa.audit.preserve'")[0]==1,"prior audit preserved")
check(query("SELECT count(*) FROM public.accounts WHERE aggregate_revision IS NULL")[0]==0,"existing accounts revisioned")
revision_create=rpc("crm_save_account_revisioned",ORG,SELLER,"create",None,None,Jsonb({"name":"QA revisioned account"}),Jsonb([{"name":"QA revisioned contact","email":"revision-contact@example.invalid"}]),Jsonb([{"name":"QA revisioned branch"}]))
revision_id=uuid.UUID(revision_create["id"])
def account_revision():
    return query("SELECT aggregate_revision FROM public.accounts WHERE id=%s AND organization_id=%s",(revision_id,ORG))[0]
rev=account_revision()
check(revision_create["account"]["aggregate_revision"]==str(rev),"receipt reflects final aggregate including children")
check(denied("crm_save_account_revisioned",OTHER,FOREIGN,"update",revision_id,rev,Jsonb({"name":"Forbidden"}),None,None,code="42501"),"revision foreign tenant denied")
check(denied("crm_save_account_revisioned",ORG,SELLER,"update",revision_id,rev,Jsonb({"name":"Forbidden"}),None,None,role="authenticated",code="42501"),"revision browser RPC denied")
check(denied("crm_save_account_revisioned",ORG,SELLER,"update",revision_id,None,Jsonb({}),None,None,code="22023"),"missing revision denied")
revision_race=race(lambda:rpc("crm_save_account_revisioned",ORG,SELLER,"update",revision_id,rev,Jsonb({"name":"QA Revision winner A"}),None,None),lambda:rpc("crm_save_account_revisioned",ORG,ADMIN,"update",revision_id,rev,Jsonb({"name":"QA Revision winner B"}),None,None))
check(sum(x[0]=="ok" for x in revision_race)==1 and sum(x==("error","40001") for x in revision_race)==1,"concurrent account revisions yield one winner")
current=account_revision();check(current!=rev,"winning save advanced revision")
revision_contact=query("SELECT id FROM public.account_contacts WHERE account_id=%s",(revision_id,))[0]
revision_branch=query("SELECT id FROM public.account_branches WHERE account_id=%s",(revision_id,))[0]
rpc("crm_mutate_contact_atomic",ORG,SELLER,"update",revision_contact,Jsonb({"name":"QA contact newer"}))
check(account_revision()!=current,"standalone contact update invalidates parent revision")
check(denied("crm_save_account_revisioned",ORG,SELLER,"update",revision_id,current,Jsonb({"name":"QA stale"}),Jsonb([]),None,code="40001"),"stale aggregate cannot remove newer contact")
check(query("SELECT name FROM public.account_contacts WHERE id=%s",(revision_contact,))[0]=="QA contact newer","newer contact preserved")
current=account_revision()
mutate("UPDATE public.account_branches SET name='QA branch newer' WHERE id=%s",(revision_branch,))
check(account_revision()!=current,"branch change invalidates parent revision")
current=account_revision(); before_name=query("SELECT name FROM public.accounts WHERE id=%s",(revision_id,))[0]
inject("account_branches","UPDATE",sql.SQL("NEW.name='QA reject branch'"))
try:
    check(denied("crm_save_account_revisioned",ORG,SELLER,"update",revision_id,current,Jsonb({"name":"QA rollback"}),None,Jsonb([{"id":str(revision_branch),"name":"QA reject branch"}])),"revisioned branch failure rejected")
    check(account_revision()==current and query("SELECT name FROM public.accounts WHERE id=%s",(revision_id,))[0]==before_name,"failed aggregate save preserves revision and name")
finally:
    uninject("account_branches")
# Exercise every aggregate edit stage with a precise injected exception and
# compare all three persisted rows, including the revision and timestamps.
def revision_snapshot():
    return query("SELECT (SELECT to_jsonb(a) FROM public.accounts a WHERE id=%s),(SELECT to_jsonb(c) FROM public.account_contacts c WHERE id=%s),(SELECT to_jsonb(b) FROM public.account_branches b WHERE id=%s)",(revision_id,revision_contact,revision_branch))
for table in ("accounts","account_contacts","account_branches"):
    snapshot=revision_snapshot(); revision=account_revision()
    inject(table,"UPDATE",sql.SQL("true"))
    try:
        check(exact_injected_failure("crm_save_account_revisioned",ORG,SELLER,"update",revision_id,revision,
            Jsonb({"name":"QA failure parent"}),Jsonb([{"id":str(revision_contact),"name":"QA failure contact"}]),
            Jsonb([{"id":str(revision_branch),"name":"QA failure branch"}])),"aggregate edit failpoint reached: "+table)
        check(revision_snapshot()==snapshot,"aggregate exact rollback: "+table)
    finally:
        uninject(table)
# The creation path must not leave an orphan parent, contact, or branch.
for table in ("accounts","account_contacts","account_branches"):
    before_create=counts(); branch_count=query("SELECT count(*) FROM public.account_branches")[0]
    inject(table,"INSERT",sql.SQL("true"))
    try:
        check(exact_injected_failure("crm_save_account_revisioned",ORG,SELLER,"create",None,None,
            Jsonb({"name":"QA rejected aggregate"}),Jsonb([{"name":"QA reject contact","email":"qa-rejected@example.invalid"}]),
            Jsonb([{"name":"QA reject branch"}])),"aggregate create failpoint reached: "+table)
        check(counts()==before_create and query("SELECT count(*) FROM public.account_branches")[0]==branch_count,"aggregate create leaves no orphan: "+table)
    finally:
        uninject(table)
legacy_saved=rpc("crm_save_account_atomic",ORG,SELLER,"update",revision_id,Jsonb({"name":"QA legacy writer"}),None,None)
check(legacy_saved["success"] and account_revision()!=current,"prior deployed writer remains compatible and advances revision")
# Catalog authorization must not be bypassable through the Data API.
# Reproduce observed legacy table/column grants only in disposable PostgreSQL.
with connect() as c:
    c.execute("GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.products TO authenticated")
    c.execute("GRANT UPDATE (name) ON public.products TO authenticated")
    if postgres_major >= 17:
        c.execute("GRANT MAINTAIN ON public.products TO authenticated")
    catalog_before = c.execute("SELECT md5(coalesce(string_agg(to_jsonb(p)::text,',' ORDER BY id),'')) FROM public.products p").fetchone()[0]
    c.execute((ROOT / "supabase/migrations/20261201232602_crm_product_catalog_acl.sql").read_text(encoding="utf-8"))
    catalog_after = c.execute("SELECT md5(coalesce(string_agg(to_jsonb(p)::text,',' ORDER BY id),'')) FROM public.products p").fetchone()[0]
check(catalog_before==catalog_after,"catalog ACL preserves every product field")
for role in ("anon","authenticated"):
    for privilege in ("INSERT","UPDATE","DELETE","TRUNCATE","REFERENCES","TRIGGER"):
        check(not query("SELECT has_table_privilege(%s,'public.products',%s)",(role,privilege))[0],"catalog direct privilege denied "+role+" "+privilege)
    for privilege in ("INSERT","UPDATE","REFERENCES"):
        check(not query("SELECT has_any_column_privilege(%s,'public.products',%s)",(role,privilege))[0],"catalog column privilege denied "+role+" "+privilege)
    if postgres_major>=17:
        check(not query("SELECT has_table_privilege(%s,'public.products','MAINTAIN')",(role,))[0],"catalog maintain denied "+role)
check(query("SELECT has_table_privilege('authenticated','public.products','SELECT')")[0],"existing authenticated select retained")
for privilege in ("SELECT","INSERT","UPDATE","DELETE"):
    check(query("SELECT has_table_privilege('service_role','public.products',%s)",(privilege,))[0],"catalog server privilege retained "+privilege)
# Supplier references are independent of legacy prices and historical opportunities.
with connect() as c:
    c.execute((ROOT / "supabase/migrations/20261202040317_crm_supplier_price_lists.sql").read_text(encoding="utf-8"))
existing, foreign_sku = uid(), uid()
known_sku="QA-PRICE-"+str(existing)
mutate("INSERT INTO public.products(id,organization_id,sku,name,category,brand,price) VALUES(%s,%s,%s,'Existing product','Hardware','QA Vendor',123)",(existing,ORG,known_sku))
mutate("INSERT INTO public.products(id,organization_id,sku,name,category,brand,price) VALUES(%s,%s,%s,'Foreign product','Hardware','QA Vendor',456)",(foreign_sku,OTHER,"QA-FOREIGN-"+str(foreign_sku)))
new_sku="QA-NEW-"+str(uid())
raw={"name":"QA supplier list","manufacturer":"QA Vendor","fileName":"supplier.csv","currency":"USD","allowNew":True,"rows":[{"sku":known_sku,"name":"Supplier name","category":"Hardware","amount":"123.4500"},{"sku":new_sku,"name":"New product","category":"Hardware","amount":"0.0001"}]}
preview=rpc("crm_preview_price_list",ORG,SELLER,Jsonb(raw))
check(preview[0]["product_id"]==str(existing) and preview[0]["disposition"]=="existing" and preview[1]["disposition"]=="create","price list preview matches tenant and missing SKU")
check(denied("crm_preview_price_list",ORG,SUPPORT,Jsonb(raw),code="42501"),"price list support denied")
check(denied("crm_preview_price_list",OTHER,SELLER,Jsonb(raw),code="42501"),"price list cross tenant actor denied")
check(denied("crm_preview_price_list",ORG,SELLER,Jsonb(raw),role="authenticated",code="42501"),"price list authenticated RPC denied")
check(denied("crm_preview_price_list",ORG,SELLER,Jsonb({**raw,"manufacturer":"Other manufacturer"}),code="22023"),"price list wrong manufacturer denied")
check(denied("crm_preview_price_list",ORG,SELLER,Jsonb({**raw,"rows":[raw["rows"][0],raw["rows"][0]]}),code="22023"),"price list duplicate SKU denied")
check(denied("crm_preview_price_list",ORG,SELLER,Jsonb({**raw,"allowNew":False}),code="22023"),"price list new SKU needs consent")
check(denied("crm_preview_price_list",ORG,SELLER,Jsonb({**raw,"rows":[{**raw["rows"][0],"amount":"0"}]}),code="22023"),"price list zero amount denied")
check(denied("crm_preview_price_list",ORG,SELLER,Jsonb({**raw,"rows":[{**raw["rows"][0],"amount":"12.34567"}]}),code="22023"),"price list excess precision denied")
check(query("SELECT count(*) FROM public.crm_price_list_batches")[0]==0,"price list preview has no writes")
mutate("UPDATE public.products SET name='Changed after preview' WHERE id=%s",(existing,))
check(denied("crm_import_price_list",ORG,SELLER,uid(),Jsonb(raw),Jsonb(preview),code="40001"),"price list stale preview denied")
preview=rpc("crm_preview_price_list",ORG,SELLER,Jsonb(raw))
request=uid()
inject("crm_price_list_items","INSERT",sql.SQL("NEW.disposition='create'"))
try:
    check(denied("crm_import_price_list",ORG,SELLER,request,Jsonb(raw),Jsonb(preview)),"price list injected failure denied")
    check(query("SELECT count(*) FROM public.crm_price_list_batches")[0]==0 and query("SELECT count(*) FROM public.products WHERE sku=%s",(new_sku,))[0]==0,"price list whole batch and new product rolled back")
finally:
    uninject("crm_price_list_items")
replies=race(lambda:rpc("crm_import_price_list",ORG,SELLER,request,Jsonb(raw),Jsonb(preview)),lambda:rpc("crm_import_price_list",ORG,SELLER,request,Jsonb(raw),Jsonb(preview)))
check(all(result[0]=="ok" for result in replies),"price list concurrent retries return receipts")
receipt=replies[0][1]; check(receipt["id"]==replies[1][1]["id"] and receipt["total"]==2 and receipt["created"]==1 and sorted(result[1]["replayed"] for result in replies)==[False,True],"price list one import and idempotent replay")
check(query("SELECT count(*) FROM public.crm_price_list_batches WHERE organization_id=%s",(ORG,))[0]==1,"price list one batch")
check(query("SELECT count(*) FROM public.crm_price_list_items WHERE batch_id=%s",(receipt["id"],))[0]==2,"price list two durable items")
check(query("SELECT name,price FROM public.products WHERE id=%s",(existing,))==("Changed after preview",123),"price list existing metadata and price preserved")
check(query("SELECT brand,category FROM public.products WHERE organization_id=%s AND sku=%s",(ORG,new_sku))==("QA Vendor","Hardware"),"price list new product explicit required metadata")
check(query("SELECT price FROM public.products WHERE id=%s",(foreign_sku,))[0]==456,"price list foreign product preserved")
check(denied("crm_import_price_list",ORG,SELLER,request,Jsonb({**raw,"name":"Modified"}),Jsonb(preview),code="22023"),"price list idempotency payload conflict rejected")
# Catalog-only imports must preserve historical costs and explicitly persist missing values.
catalog_sku="QA-CATALOG-"+str(uid())
catalog={**raw,"name":"Catalog only","currency":None,"rows":[{**raw["rows"][0],"amount":None},{"sku":catalog_sku,"name":"Catalog product","category":"Hardware","amount":None}]}
check(denied("crm_preview_price_list",ORG,SELLER,Jsonb({**catalog,"currency":"USD"}),code="22023"),"price list blank costs with currency denied")
check(denied("crm_preview_price_list",ORG,SELLER,Jsonb({**raw,"currency":None}),code="22023"),"price list positive cost without currency denied")
check(denied("crm_preview_price_list",ORG,SELLER,Jsonb({**catalog,"rows":[{**catalog["rows"][0],"amount":""}]}),code="22023"),"price list forged blank string rejected")
check(denied("crm_preview_price_list",ORG,SELLER,Jsonb({**catalog,"rows":[{**catalog["rows"][0],"amount":0}]}),code="22023"),"price list forged numeric zero rejected")
catalog_preview=rpc("crm_preview_price_list",ORG,SELLER,Jsonb(catalog))
check(all(row["amount"] is None for row in catalog_preview),"price list catalog preview null costs")
catalog_receipt=rpc("crm_import_price_list",ORG,SELLER,uid(),Jsonb(catalog),Jsonb(catalog_preview))
check(catalog_receipt["total"]==2 and catalog_receipt["created"]==1,"price list catalog receipt")
check(query("SELECT currency IS NULL FROM public.crm_price_list_batches WHERE id=%s",(catalog_receipt["id"],))[0],"price list catalog currency null")
check(query("SELECT count(*) FROM public.crm_price_list_items WHERE batch_id=%s AND amount IS NULL",(catalog_receipt["id"],))[0]==2,"price list catalog costs null")
check(query("SELECT cost IS NULL,price IS NULL FROM public.products WHERE sku=%s",(catalog_sku,))==(True,True),"price list catalog new product no fabricated monetary values")
check(query("SELECT price FROM public.products WHERE id=%s",(existing,))[0]==123,"price list catalog reimport preserves existing price")
check(query("SELECT amount::text FROM public.crm_price_list_items WHERE batch_id=%s AND sku=%s",(receipt["id"],known_sku))[0]=="123.4500","price list catalog reimport preserves old reference")
mixed={**raw,"name":"Mixed list","rows":[raw["rows"][0],{**raw["rows"][1],"amount":None}]}
mixed_preview=rpc("crm_preview_price_list",ORG,SELLER,Jsonb(mixed))
mixed_receipt=rpc("crm_import_price_list",ORG,SELLER,uid(),Jsonb(mixed),Jsonb(mixed_preview))
check(mixed_receipt["created"]==0 and mixed_receipt["total"]==2,"price list mixed receipt")
check(query("SELECT count(*) FROM public.crm_price_list_items WHERE batch_id=%s AND amount IS NULL",(mixed_receipt["id"],))[0]==1,"price list mixed missing cost retained")
check(query("SELECT count(*) FROM public.crm_price_list_items WHERE batch_id=%s AND amount>0",(mixed_receipt["id"],))[0]==1,"price list mixed positive cost retained")
for role in ("anon","authenticated"):
    for table in ("crm_price_list_batches","crm_price_list_items"):
        for privilege in ("SELECT","INSERT","UPDATE","DELETE","TRUNCATE","REFERENCES","TRIGGER"):
            check(not query("SELECT has_table_privilege(%s,%s,%s)",(role,"public."+table,privilege))[0],"price list direct privilege denied "+role+" "+table+" "+privilege)
for table in ("crm_price_list_batches","crm_price_list_items"):
    for privilege in ("UPDATE","DELETE","TRUNCATE"):
        check(not query("SELECT has_table_privilege('service_role',%s,%s)",("public."+table,privilege))[0],"price list history immutable to service role "+table+" "+privilege)
# Administrative operations: exact versioned migration in the disposable schema after all predecessors.
with connect() as c:
    c.execute((ROOT / "supabase/migrations/20261207154015_crm_admin_atomic_audit.sql").read_text(encoding="utf-8"))
admin_target=uid()
mutate("INSERT INTO auth.users(id) VALUES(%s)",(admin_target,))
mutate("INSERT INTO public.profiles(id,organization_id,role,status,full_name) VALUES(%s,%s,'vendedor','active','QA admin target')",(admin_target,ORG))
profile_patch=Jsonb({"full_name":"Updated QA","role":"manager","roles":["manager","support"]})
profile_args=(ORG,ADMIN,admin_target,"users.update",profile_patch)
for actor in (SELLER,SUPPORT,FOREIGN):
    check(denied("crm_update_admin_profile_atomic",ORG,actor,admin_target,"users.update",profile_patch,code="42501"),"admin profile current actor role verified")
    check(denied("crm_save_organization_settings_atomic",ORG,actor,Jsonb({"name":"QA"}),code="42501"),"organization current actor role verified")
check(denied("crm_update_admin_profile_atomic",ORG,ADMIN,FOREIGN,"users.update",profile_patch,code="42501"),"foreign target denied")
for bad in ({"organization_id":str(OTHER)},{"status":"inactive"},{"role":"unknown"},{"role":"admin","roles":["manager"]},{"role":"manager","roles":["manager","manager"]},{"roles":[]},{"phone":42}):
    check(denied("crm_update_admin_profile_atomic",ORG,ADMIN,admin_target,"users.update",Jsonb(bad),code="22023"),"malformed or forbidden profile fields denied")
for role in ("anon","authenticated"):
    check(denied("crm_update_admin_profile_atomic",*profile_args,role=role,code="42501"),"profile RPC browser denied")
    check(denied("crm_save_organization_settings_atomic",ORG,ADMIN,Jsonb({"name":"QA"}),role=role,code="42501"),"organization RPC browser denied")
profile_before=query("SELECT full_name,role,roles,status,updated_at FROM public.profiles WHERE id=%s",(admin_target,))
org_before=query("SELECT value,updated_at FROM public.app_settings WHERE organization_id=%s AND key='organization'",(ORG,))
pipeline_before=rpc("crm_read_pipeline_order",ORG,ADMIN)
pipeline_revision=uuid.UUID(pipeline_before["revision"])
audit_before=query("SELECT count(*) FROM public.audit_logs WHERE organization_id=%s AND user_name=%s AND action LIKE 'admin.%%.committed'",(ORG,str(ADMIN)))[0]
archive_deal,_=make_deal(owner=admin_target,products=False)
org_args=(ORG,ADMIN,Jsonb({"name":"QA atomic org","support_email":"qa@example.invalid"}))
# Avoid a literal percent in a psycopg parameterized DDL statement.
inject("audit_logs","INSERT",sql.SQL("left(NEW.action,6) = 'admin.' AND right(NEW.action,10) = '.committed'"))
try:
    check(exact_injected_failure("crm_update_admin_profile_atomic",*profile_args),"profile audit failure reached")
    check(exact_injected_failure("crm_save_organization_settings_atomic",*org_args),"organization audit failure reached")
    check(exact_injected_failure("crm_archive_user_atomic",ORG,ADMIN,admin_target,SELLER),"archive audit failure reached")
    check(exact_injected_failure("crm_save_pipeline_order",ORG,ADMIN,pipeline_revision,Jsonb(order0)),"pipeline audit failure reached")
finally:
    uninject("audit_logs")
check(query("SELECT full_name,role,roles,status,updated_at FROM public.profiles WHERE id=%s",(admin_target,))==profile_before,"profile and archive rollback on audit failure")
check(query("SELECT value,updated_at FROM public.app_settings WHERE organization_id=%s AND key='organization'",(ORG,))==org_before,"organization rollback on audit failure")
check(query("SELECT owner_id FROM public.deals WHERE id=%s",(archive_deal,))[0]==admin_target,"portfolio handoff rolled back on audit failure")
check(rpc("crm_read_pipeline_order",ORG,ADMIN)==pipeline_before,"pipeline revision rolled back on audit failure")
check(query("SELECT count(*) FROM public.audit_logs WHERE organization_id=%s AND user_name=%s AND action LIKE 'admin.%%.committed'",(ORG,str(ADMIN)))[0]==audit_before,"no false committed audit on rollback")
check(rpc("crm_update_admin_profile_atomic",*profile_args)["id"]==str(admin_target),"profile transaction receipt")
check(query("SELECT full_name,role,roles FROM public.profiles WHERE id=%s",(admin_target,))==("Updated QA","manager",["manager","support"]),"profile persisted exact fields")
check(rpc("crm_update_admin_profile_atomic",ORG,ADMIN,admin_target,"users.update_role",Jsonb({"role":"vendedor"}))["success"],"role-only transaction")
check(rpc("crm_save_organization_settings_atomic",*org_args)["key"]=="organization","organization transaction receipt")
check(rpc("crm_save_pipeline_order",ORG,ADMIN,pipeline_revision,Jsonb(order0))["success"],"pipeline transaction receipt")
check(rpc("crm_archive_user_atomic",ORG,ADMIN,admin_target,SELLER)["success"],"archive transaction receipt")
check(query("SELECT count(*) FROM public.audit_logs WHERE organization_id=%s AND user_name=%s AND action LIKE 'admin.%%.committed'",(ORG,str(ADMIN)))[0]==audit_before+5,"one committed audit per successful administrative mutation")
# Integration registrations and supplier imports: transactional committed audit.
with connect() as c:
    c.execute((ROOT / "supabase/migrations/20261207185117_crm_integration_import_atomic_audit.sql").read_text(encoding="utf-8"))
reg2,key2,legacy2,draft2=uid(),uid(),uid(),uid()
mutate("INSERT INTO public.integrations(id,organization_id,name,provider,status,config_json) VALUES(%s,%s,'QA audit','qa','connected',%s)",(reg2,ORG,Jsonb({"synthetic_secret":"not in audit"})))
mutate("INSERT INTO public.api_keys(id,organization_id,name,token_prefix,status) VALUES(%s,%s,'QA audit key','synthetic-audit-prefix','active')",(key2,ORG))
mutate("INSERT INTO public.webhooks(id,organization_id,url,events,status,configuration_version) VALUES(%s,%s,'https://audit-legacy.example.invalid/private',ARRAY['deal.created'],'active',0),(%s,%s,'https://audit-draft.example.invalid/private',ARRAY['deal.created'],'inactive',1)",(legacy2,ORG,draft2,ORG))
fields2={"url":"https://audit-new.example.invalid/private","events":["deal.updated"]}
registration_cases=[
    ("integration","disconnect",reg2,{"expected_status":"connected"},"toggle","disconnected"),
    ("api_key","revoke",key2,{},"apikey.revoke","revoked"),
    ("webhook","create_draft",None,fields2,"webhook.create","inactive"),
    ("webhook","pause",legacy2,{},"webhook.pause","inactive"),
    ("webhook","delete_draft",draft2,{},"webhook.delete","deleted"),
]
import_sku="QA-AUDIT-"+str(uid())
import_raw={**raw,"name":"QA audit supplier list","rows":[raw["rows"][0],{"sku":import_sku,"name":"Audit new product","category":"Hardware","amount":"10.0000"}]}
import_preview=rpc("crm_preview_price_list",ORG,SELLER,Jsonb(import_raw))
import_request=uid()
import_args=(ORG,SELLER,import_request,Jsonb(import_raw),Jsonb(import_preview))
def new_audit_count():
    return query("SELECT count(*) FROM public.audit_logs WHERE organization_id=%s AND (left(action,19)='admin.integrations.' OR action='admin.products.pricelist.update.committed') AND right(action,10)='.committed'",(ORG,))[0]
def registration_snapshot():
    return query("""SELECT (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.integrations t WHERE organization_id=%s),
       (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.api_keys t WHERE organization_id=%s),
       (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.webhooks t WHERE organization_id=%s)""",(ORG,ORG,ORG))
def import_snapshot():
    return query("""SELECT (SELECT count(*) FROM public.crm_price_list_batches WHERE organization_id=%s),
       (SELECT count(*) FROM public.crm_price_list_items WHERE organization_id=%s),
       (SELECT count(*) FROM public.products WHERE organization_id=%s),
       (SELECT count(*) FROM public.products WHERE organization_id=%s AND sku=%s)""",(ORG,ORG,ORG,ORG,import_sku))
audit_count_before=new_audit_count()
reg_before=registration_snapshot(); imp_before=import_snapshot()
for role in ("anon","authenticated"):
    check(denied("crm_manage_integration_registration",ORG,ADMIN,"integration","disconnect",reg2,Jsonb({"expected_status":"connected"}),role=role,code="42501"),"registration committed audit RPC denied "+role)
    check(denied("crm_import_price_list",*import_args,role=role,code="42501"),"supplier committed audit RPC denied "+role)
check(denied("crm_manage_integration_registration",ORG,SELLER,"integration","disconnect",reg2,Jsonb({"expected_status":"connected"}),code="42501"),"registration actor role remains enforced")
check(denied("crm_manage_integration_registration",OTHER,FOREIGN,"integration","disconnect",reg2,Jsonb({"expected_status":"connected"})),"registration cross tenant remains denied")
check(denied("crm_import_price_list",ORG,SUPPORT,import_request,Jsonb(import_raw),Jsonb(import_preview),code="42501"),"supplier actor role remains enforced")
check(denied("crm_import_price_list",OTHER,SELLER,import_request,Jsonb(import_raw),Jsonb(import_preview),code="42501"),"supplier cross tenant remains denied")
# Failure must be reached at the audit INSERT after the actual business write.
inject("audit_logs","INSERT",sql.SQL("(left(NEW.action,19)='admin.integrations.' OR NEW.action='admin.products.pricelist.update.committed') AND right(NEW.action,10)='.committed'"))
try:
    for kind,mode,key,fields,action,_ in registration_cases:
        check(exact_injected_failure("crm_manage_integration_registration",ORG,ADMIN,kind,mode,key,Jsonb(fields)),"registration audit failure reached "+action)
        check(registration_snapshot()==reg_before,"registration audit failure rolled back "+action)
    check(exact_injected_failure("crm_import_price_list",*import_args),"supplier audit failure reached")
    check(import_snapshot()==imp_before,"supplier audit failure rolled back batch, lines and products")
    check(new_audit_count()==audit_count_before,"no false committed integration or supplier audit on rollback")
finally:
    uninject("audit_logs")
for kind,mode,key,fields,action,status in registration_cases:
    if mode=="create_draft":
        # Only the single successful concurrent creation may emit a committed event.
        results=race(lambda:registration_rpc(kind,mode,key,fields),lambda:registration_rpc(kind,mode,key,fields))
        check(sum(result[0]=="ok" for result in results)==1,"audit candidate concurrent draft creation is unique")
        registration_receipt=next(result[1] for result in results if result[0]=="ok")
    else:
        registration_receipt=registration_rpc(kind,mode,key,fields)
    check(registration_receipt["status"]==status,"registration confirmed "+action)
    check(query("SELECT count(*) FROM public.audit_logs WHERE organization_id=%s AND user_name=%s AND action=%s AND category='security' AND details=%s",(ORG,str(ADMIN),"admin.integrations."+action+".committed","target="+registration_receipt["id"]))[0]==1,"registration exact payload-free audit "+action)
check(query("SELECT status FROM public.integrations WHERE id=%s",(reg2,))[0]=="disconnected","audit disconnection persisted")
check(query("SELECT status,token_prefix FROM public.api_keys WHERE id=%s",(key2,))==("revoked","synthetic-audit-prefix"),"audit revocation preserved legacy credential record")
check(query("SELECT status,configuration_version,last_triggered FROM public.webhooks WHERE organization_id=%s AND url=%s",(ORG,fields2["url"]))==("inactive",1,None),"audit draft remains inactive and undelivered")
check(query("SELECT status FROM public.webhooks WHERE id=%s",(legacy2,))[0]=="inactive","audit webhook pause persisted")
check(query("SELECT count(*) FROM public.webhooks WHERE id=%s",(draft2,))[0]==0,"audit draft deletion persisted")
check(denied("crm_manage_integration_registration",ORG,ADMIN,"webhook","delete_draft",legacy2,Jsonb({})),"protected legacy webhook still cannot delete")
check(new_audit_count()==audit_count_before+5,"exactly five successful registration audits")
# Historical import receipts predate this migration; replay must not backfill an invented event.
check(rpc("crm_import_price_list",ORG,SELLER,request,Jsonb(raw),Jsonb(preview))["replayed"],"existing supplier receipt replay retained")
check(new_audit_count()==audit_count_before+5,"old import replay does not invent audit history")
import_replies=race(lambda:rpc("crm_import_price_list",*import_args),lambda:rpc("crm_import_price_list",*import_args))
check(all(result[0]=="ok" for result in import_replies),"supplier audited concurrent retries both return receipt")
import_receipts=[result[1] for result in import_replies]
check(len({r["id"] for r in import_receipts})==1 and sorted(r["replayed"] for r in import_receipts)==[False,True],"one supplier import and one exact replay")
import_id=import_receipts[0]["id"]
check(query("SELECT count(*) FROM public.crm_price_list_batches WHERE organization_id=%s AND request_id=%s",(ORG,import_request))[0]==1,"audited supplier batch persisted once")
check(query("SELECT count(*) FROM public.crm_price_list_items WHERE batch_id=%s",(import_id,))[0]==2,"audited supplier items persisted")
check(query("SELECT count(*) FROM public.products WHERE organization_id=%s AND sku=%s",(ORG,import_sku))[0]==1,"audited supplier new product persisted once")
check(query("SELECT count(*) FROM public.audit_logs WHERE organization_id=%s AND user_name=%s AND action='admin.products.pricelist.update.committed' AND category='security' AND details=%s",(ORG,str(SELLER),"batch="+import_id))[0]==1,"supplier one exact payload-free audit")
check(rpc("crm_import_price_list",*import_args)["replayed"],"audited supplier replay remains idempotent")
check(denied("crm_import_price_list",ORG,SELLER,import_request,Jsonb({**import_raw,"name":"Changed"}),Jsonb(import_preview),code="22023"),"audited supplier changed replay rejected")
check(new_audit_count()==audit_count_before+6,"exactly one supplier audit despite retries and conflict")

# Audit read integrity: reproduce the observed direct table/column grants before hardening.
with connect() as c:
    c.execute("GRANT SELECT ON public.audit_logs TO authenticated")
    c.execute("GRANT SELECT (action) ON public.audit_logs TO anon")
    c.execute('DROP POLICY IF EXISTS "Users can view logs of their organization" ON public.audit_logs')
    c.execute('CREATE POLICY "Users can view logs of their organization" ON public.audit_logs FOR SELECT TO authenticated USING (true)')
    c.execute((ROOT / "supabase/migrations/20261207233254_crm_audit_history.sql").read_text(encoding="utf-8"))
for role in ("anon","authenticated"):
    for privilege in ("SELECT","INSERT","UPDATE","DELETE","TRUNCATE","REFERENCES","TRIGGER"):
        check(not query("SELECT has_table_privilege(%s,'public.audit_logs',%s)",(role,privilege))[0],"audit history direct table grant denied "+role+" "+privilege)
    for privilege in ("SELECT","INSERT","UPDATE","REFERENCES"):
        check(not query("SELECT has_any_column_privilege(%s,'public.audit_logs',%s)",(role,privilege))[0],"audit history direct column grant denied "+role+" "+privilege)
    check(denied("crm_read_audit_history",ORG,ADMIN,"30","all","",None,None,None,role=role,code="42501"),"audit history RPC denied "+role)
check(query("SELECT has_table_privilege('service_role','public.audit_logs','SELECT') AND has_table_privilege('service_role','public.audit_logs','INSERT')")[0],"audit service reader/writer preserved")
check(query("SELECT count(*) FROM public.audit_logs WHERE action='qa.audit.preserve'")[0]==1,"audit history legacy row preserved")
for actor in (SELLER,SUPPORT,FOREIGN):
    check(denied("crm_read_audit_history",ORG,actor,"30","all","",None,None,None,code="42501"),"audit history denied non-admin or foreign actor "+str(actor==FOREIGN))
check(denied("crm_read_audit_history",OTHER,ADMIN,"30","all","",None,None,None,code="42501"),"audit history tenant spoof denied")
check(denied("crm_read_audit_history",ORG,ADMIN,"365","all","",None,None,None,code="22023"),"audit history invalid period denied")
check(denied("crm_read_audit_history",ORG,ADMIN,"30","bogus","",None,None,None,code="22023"),"audit history invalid category denied")
check(denied("crm_read_audit_history",ORG,ADMIN,"30","all","x"*121,None,None,None,code="22023"),"audit history overlong search denied")
check(denied("crm_read_audit_history",ORG,ADMIN,"30","all","",None,None,uid(),code="22023"),"audit history cursor without anchor denied")
# >1000 equal-timestamp rows prove stable UUID tie-break, no cap and no duplicate.
audit_needle="qa.audit_literal_%"+str(uid())
with connect() as c:
    c.execute("""INSERT INTO public.audit_logs(organization_id,user_name,action,details,category,ip_address,created_at)
      SELECT %s,'Synthetic audit',%s,NULL,'security','0.0.0.0',now()-interval '1 day' FROM generate_series(1,1053)""",(ORG,audit_needle))
    c.execute("""INSERT INTO public.audit_logs(organization_id,user_name,action,category,created_at) VALUES
      (%s,'Synthetic audit',%s,'security',now()-interval '120 days'),(%s,'Synthetic audit',%s,'auth',now()-interval '1 day'),(%s,'Synthetic audit',%s,'security',now()-interval '1 day'),(%s,'Synthetic audit',%s,'security',now()-interval '1 day')""",(ORG,audit_needle,ORG,audit_needle,OTHER,audit_needle,ORG,audit_needle.replace('_','Z').replace('%','Z')))
first_page=rpc("crm_read_audit_history",ORG,ADMIN,"30","security",audit_needle,None,None,None)
check(first_page["success"] and first_page["organization_id"]==str(ORG) and len(first_page["items"])==50 and first_page["has_more"],"audit history first page exact capacity")
check(all(row["ip_address"] is None and row["organization_id"]==str(ORG) for row in first_page["items"]),"audit history missing IP and tenant projection truthful")
anchor=first_page["as_of"]
anchor_dt=datetime.fromisoformat(anchor)
mutate("INSERT INTO public.audit_logs(organization_id,user_name,action,category,created_at) VALUES(%s,'Synthetic new',%s,'security',%s::timestamptz+interval '1 microsecond')",(ORG,audit_needle,anchor_dt))
ids=[]; current=first_page
while True:
    ids.extend(row["id"] for row in current["items"])
    check(current["as_of"]==anchor,"audit history anchor retained")
    if not current["has_more"]: break
    check(len(ids)<=1053,"audit history pagination bounded")
    last=current["items"][-1]
    current=rpc("crm_read_audit_history",ORG,ADMIN,"30","security",audit_needle,anchor_dt,datetime.fromisoformat(last["created_at"]),uuid.UUID(last["id"]))
check(len(ids)==1053 and len(set(ids))==1053 and ids==sorted(ids,reverse=True),"audit history stable complete 1053 rows without duplicates, literal search and tenant isolation")
check(len(rpc("crm_read_audit_history",ORG,ADMIN,"30","auth",audit_needle,anchor_dt,None,None)["items"])==1,"audit history category filter real")
check(len(rpc("crm_read_audit_history",OTHER,FOREIGN,"30","security",audit_needle,anchor_dt,None,None)["items"])==1,"audit history other tenant isolated")
check(not rpc("crm_read_audit_history",ORG,ADMIN,"30","security","does-not-exist",anchor_dt,None,None)["items"],"audit history real empty result")
all_time=rpc("crm_read_audit_history",ORG,ADMIN,"all","security",audit_needle,anchor_dt,None,None)
check(all_time["has_more"],"audit history all period available")
old=rpc("crm_read_audit_history",ORG,ADMIN,"all","security",audit_needle,anchor_dt,datetime.fromisoformat(first_page["items"][0]["created_at"]),uuid.UUID(ids[-1]))
check(len(old["items"])==1 and old["items"][0]["id"] not in ids,"audit history older entry reachable after recent pages")

# Reproduce the live unscoped profile trigger and nullable profile membership
# in the disposable database, then prove the new private trigger/constraint.
with connect() as c:
    c.execute("ALTER TABLE public.profiles ALTER COLUMN organization_id DROP NOT NULL")
    c.execute((ROOT / "supabase/migrations/20261206205532_crm_invitation_security.sql").read_text(encoding="utf-8"))
    c.execute("""CREATE FUNCTION public.log_activity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $legacy$
      BEGIN INSERT INTO public.audit_logs(user_name,action,details,category)
      VALUES('System/Unknown','profiles Updated','Updated record ID: '||NEW.id::text,'auth'); RETURN NULL; END
      $legacy$""")
    c.execute("CREATE TRIGGER audit_profiles_changes AFTER INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.log_activity()")
    c.execute("UPDATE public.profiles SET updated_at=clock_timestamp() WHERE id=%s",(ADMIN,))
legacy_audit=query("SELECT to_jsonb(l) FROM public.audit_logs l WHERE organization_id IS NULL AND details=%s",("Updated record ID: "+str(ADMIN),))[0]
unscoped_before=query("SELECT count(*) FROM public.audit_logs WHERE organization_id IS NULL")[0]
with connect() as c:
    # Model a verified JWT subject in the synthetic auth.uid fixture only.
    c.execute("""CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
       AS $uid$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $uid$""")
    c.execute((ROOT / "supabase/migrations/20261208104317_crm_profile_audit.sql").read_text(encoding="utf-8"))
check(query("SELECT to_regprocedure('public.log_activity()') IS NULL")[0],"obsolete public profile trigger function removed")
check(query("""SELECT count(*) FROM pg_trigger WHERE tgrelid='public.profiles'::regclass
  AND tgname='audit_profiles_changes' AND tgfoid=to_regprocedure('crm_internal.log_profile_activity()') AND NOT tgisinternal""")[0]==1,"exact private profile trigger installed")
check(query("""SELECT NOT convalidated FROM pg_constraint WHERE conrelid='public.audit_logs'::regclass
  AND conname='crm_audit_new_org_required'""")[0],"new-write constraint preserves unvalidated historical rows")
check(query("SELECT to_jsonb(l) FROM public.audit_logs l WHERE id=%s",(uuid.UUID(legacy_audit["id"]),))[0]==legacy_audit,"legacy record byte-equivalent projection preserved")
check(query("SELECT relrowsecurity FROM pg_class WHERE oid='crm_internal.profile_audit_unscoped'::regclass")[0],"unscoped ledger RLS enabled")
for role in ("anon","authenticated","service_role"):
    check(not query("SELECT has_function_privilege(%s,'crm_internal.log_profile_activity()','EXECUTE')",(role,))[0],"private trigger direct execute denied "+role)
    for privilege in ("SELECT","INSERT","UPDATE","DELETE","TRUNCATE","REFERENCES","TRIGGER"):
        check(not query("SELECT has_table_privilege(%s,'crm_internal.profile_audit_unscoped',%s)",(role,privilege))[0],"private ledger table ACL denied "+role+" "+privilege)
    for privilege in ("SELECT","INSERT","UPDATE","REFERENCES"):
        check(not query("SELECT has_any_column_privilege(%s,'crm_internal.profile_audit_unscoped',%s)",(role,privilege))[0],"private ledger column ACL denied "+role+" "+privilege)
def service_write(statement, params=(), actor=None):
    with connect() as c:
        c.execute("SET ROLE service_role")
        if actor:
            c.execute("SELECT set_config('request.jwt.claim.sub',%s,false)",(str(actor),))
        c.execute(statement,params)
def service_write_denied(statement, params=(), code=None):
    try:
        service_write(statement,params)
    except psycopg.Error as e:
        return e.sqlstate==code
    return False
check(service_write_denied("INSERT INTO public.audit_logs(user_name,action,category) VALUES('QA','qa.null.forbidden','security')",code="23514"),"service writer cannot create new orphan")
check(service_write_denied("UPDATE public.audit_logs SET details=details WHERE id=%s",(uuid.UUID(legacy_audit["id"]),),code="23514"),"legacy orphan cannot be accidentally rewritten without scope")
check(service_write_denied("SELECT * FROM crm_internal.profile_audit_unscoped",code="42501"),"private ledger service read actually denied")
def profile_audits(subject, action=None):
    return query("""SELECT coalesce(jsonb_agg(jsonb_build_object('org',organization_id,'actor',user_name,'action',action,'ip',ip_address,'category',category) ORDER BY created_at,id),'[]'::jsonb)
      FROM public.audit_logs WHERE details=%s AND (%s::text IS NULL OR action=%s::text)""",("target="+str(subject),action,action))[0]
def private_events(subject):
    return query("""SELECT coalesce(jsonb_agg(jsonb_build_object('event',event_type,'before',before_org,'after',after_org) ORDER BY occurred_at,id),'[]'::jsonb)
      FROM crm_internal.profile_audit_unscoped WHERE subject_id=%s""",(subject,))[0]
subject=uid()
mutate("INSERT INTO auth.users(id) VALUES(%s)",(subject,))
service_write("INSERT INTO public.profiles(id,organization_id,role,status,full_name) VALUES(%s,%s,'vendedor','active','Synthetic subject')",(subject,ORG),actor=ADMIN)
check(profile_audits(subject,"profiles Created")==[{"org":str(ORG),"actor":str(ADMIN),"action":"profiles Created","ip":None,"category":"auth"}],"scoped creation records verified actor and tenant without IP or name")
service_write("UPDATE public.profiles SET full_name='Changed synthetic' WHERE id=%s",(subject,),actor=FOREIGN)
check(profile_audits(subject,"profiles Updated")==[{"org":str(ORG),"actor":"System/Unknown","action":"profiles Updated","ip":None,"category":"auth"}],"foreign actor not exposed or misattributed")
service_write("UPDATE public.profiles SET full_name='Changed again' WHERE id=%s",(subject,),actor=SELLER)
check(profile_audits(subject,"profiles Updated")[-1]["actor"]==str(SELLER),"same tenant active actor captured")
check(not private_events(subject),"scoped events do not enter unscoped ledger")
admin_before=profile_audits(subject)
check(rpc("crm_update_admin_profile_atomic",ORG,ADMIN,subject,"users.update",Jsonb({"full_name":"Updated via admin"}))["success"],"existing administrative profile RPC remains functional")
admin_after=profile_audits(subject)
check(len(admin_after)==len(admin_before)+2 and sum(x["action"]=="admin.users.update.committed" and x["actor"]==str(ADMIN) for x in admin_after)==1,"profile trigger and exact committed audit coexist")
scoped_before=profile_audits(subject)
service_write("UPDATE public.profiles SET organization_id=%s WHERE id=%s",(OTHER,subject))
service_write("UPDATE public.profiles SET organization_id=NULL WHERE id=%s",(subject,))
check(profile_audits(subject)==scoped_before,"cross-tenant move and removal never leak events into either tenant")
check(private_events(subject)==[{"event":"membership_changed","before":str(ORG),"after":str(OTHER)},{"event":"membership_changed","before":str(OTHER),"after":None}],"private ledger retains exact transitions without retroactive scope")
# An invitation is issued before the Auth user has an enrolled profile.
invite_email="audit-invite-"+str(uid())+"@example.invalid"
invited=uid()
inv=rpc("crm_create_invitation_atomic",ORG,ADMIN,invite_email,"vendedor")
check(inv["success"],"existing invitation issuance remains functional")
mutate("INSERT INTO auth.users(id) VALUES(%s)",(invited,))
service_write("INSERT INTO public.profiles(id,organization_id,role,status,email,full_name) VALUES(%s,NULL,'vendedor','active',%s,'Unassigned fixture')",(invited,invite_email))
check(not profile_audits(invited),"pre-enrollment profile not attributed to any tenant")
check(private_events(invited)==[{"event":"insert_unassigned","before":None,"after":None}],"pre-enrollment creation retained privately")
before_profile=query("SELECT to_jsonb(p) FROM public.profiles p WHERE id=%s",(invited,))[0]
inject("profile_audit_unscoped","INSERT",sql.SQL("NEW.event_type='update_unassigned'"),schema="crm_internal")
try:
    check(service_write_denied("UPDATE public.profiles SET full_name='Must roll back' WHERE id=%s",(invited,),code="P0001"),"private ledger failure reaches profile update")
    check(query("SELECT to_jsonb(p) FROM public.profiles p WHERE id=%s",(invited,))[0]==before_profile,"private audit failure rolls back profile")
finally:
    uninject("profile_audit_unscoped",schema="crm_internal")
service_write("UPDATE public.profiles SET full_name='Unassigned edit' WHERE id=%s",(invited,))
check(private_events(invited)==[{"event":"insert_unassigned","before":None,"after":None},{"event":"update_unassigned","before":None,"after":None}],"unassigned edit retained privately")
inv_id=uuid.UUID(inv["id"])
invite_args=(inv_id,invited,invite_email)
inject("audit_logs","INSERT",sql.SQL("NEW.action='profiles Updated'"))
try:
    check(exact_injected_failure("crm_redeem_invitation_atomic",*invite_args),"scoped profile audit failure reaches actual invitation redemption")
    check(query("SELECT organization_id FROM public.profiles WHERE id=%s",(invited,))[0] is None and query("SELECT status FROM public.invitations WHERE id=%s",(inv_id,))[0]=="pending","profile and invitation roll back together on audit failure")
    check(not profile_audits(invited),"failed redemption leaves no false scoped event")
finally:
    uninject("audit_logs")
check(rpc("crm_redeem_invitation_atomic",*invite_args)["success"],"real invitation redemption accepts unassigned profile")
check(query("SELECT organization_id FROM public.profiles WHERE id=%s",(invited,))[0]==ORG and query("SELECT status FROM public.invitations WHERE id=%s",(inv_id,))[0]=="accepted","actual membership and invitation persisted")
check(profile_audits(invited,"profiles Updated")==[{"org":str(ORG),"actor":"System/Unknown","action":"profiles Updated","ip":None,"category":"auth"}],"assignment event scoped only at actual membership")
check(query("SELECT count(*) FROM public.audit_logs WHERE action='admin.users.invite.redeemed' AND user_name=%s AND organization_id=%s",(str(invited),ORG))[0]==1,"committed invitation receipt preserved")
check(len(private_events(invited))==2,"pre-membership events remain private after redemption")
check(query("SELECT count(*) FROM public.audit_logs WHERE organization_id IS NULL")[0]==unscoped_before,"no new unscoped public audit records")
check(query("SELECT to_jsonb(l) FROM public.audit_logs l WHERE id=%s",(uuid.UUID(legacy_audit["id"]),))[0]==legacy_audit,"legacy history unchanged after real writes")
# Verify the private trigger's output is visible through the existing scoped RPC,
# and the removed/foreign organization cannot see another tenant's prior event.
visible=rpc("crm_read_audit_history",ORG,ADMIN,"all","auth","profiles Created",None,None,None)
check(any(x["details"]=="target="+str(subject) for x in visible["items"]),"new scoped events readable by own tenant admin")
foreign_visible=rpc("crm_read_audit_history",OTHER,FOREIGN,"all","auth","profiles Created",None,None,None)
check(not any(x["details"]=="target="+str(subject) for x in foreign_visible["items"]),"other tenant cannot see scoped profile creation")

print(json.dumps({"status":"PASS","sha":sha,"postgres_major":postgres_major,"schema_shape":shape,"checks":len(passed),"passed":passed,"isolated":True,"production":False},ensure_ascii=False))
