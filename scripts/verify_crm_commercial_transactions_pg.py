"""Real PostgreSQL 16 contract tests. A disposable database, never a hosted target.
Auth fixture is deliberately minimal; the separate Supabase browser gate verifies
actual Auth/PostgREST. Every transactional function is the application SQL source.
"""
import concurrent.futures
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
        "supabase/changes/commercial_transactions.sql",
    ):
        c.execute((ROOT / file).read_text(encoding="utf-8"))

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
    mutate("INSERT INTO public.leads(id,organization_id,company,contact_name,email,phone,interest,status,value) VALUES(%s,%s,'Synthetic company','Synthetic contact','qa@example.invalid','51999999999','Product','Novo',%s)", (key,org,value))
    return key, Jsonb({"cnpj":cnpj})

def make_deal(owner=SELLER, org=ORG, products=True, stage="negotiation"):
    key, evidence = uid(), uid()
    mutate("INSERT INTO public.deals(id,organization_id,title,owner_id,stage,billing_type,value) VALUES(%s,%s,'Synthetic deal',%s,%s,'direct',20)", (key,org,owner,stage))
    mutate("INSERT INTO public.documents(id,organization_id,entity_type,entity_id,category,file_path) VALUES(%s,%s,'deal',%s,'ordem_compra','synthetic-evidence')",(evidence,org,key))
    if products:
        mutate("INSERT INTO public.deal_products(organization_id,deal_id,name,sku,quantity,unit_price,cost,margin) VALUES(%s,%s,'Synthetic product','QA',2,10,5,50)", (org,key))
    return key,evidence

def counts():
    return query("""SELECT (SELECT count(*) FROM public.accounts),
        (SELECT count(*) FROM public.account_contacts),(SELECT count(*) FROM public.deals),
        (SELECT count(*) FROM public.sales_orders),(SELECT count(*) FROM public.sales_order_items),
        (SELECT count(*) FROM public.sales_order_installments),(SELECT count(*) FROM crm_internal.commercial_transaction_receipts)""")

def inject(table, event, predicate):
    # Controlled synthetic failure AFTER earlier writes in the same transaction.
    mutate(sql.SQL("CREATE FUNCTION public.qa_transaction_failure() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''QA_INJECTED_FAILURE''; END;'"))
    mutate(sql.SQL("CREATE TRIGGER qa_transaction_failure BEFORE {} ON public.{} FOR EACH ROW WHEN ({}) EXECUTE FUNCTION public.qa_transaction_failure()").format(
        sql.SQL(event),sql.Identifier(table),predicate))

def uninject(table):
    mutate(sql.SQL("DROP TRIGGER qa_transaction_failure ON public.{}").format(sql.Identifier(table)))
    mutate("DROP FUNCTION public.qa_transaction_failure()")

rpc_names = {
 "crm_convert_lead_atomic": "uuid,uuid,uuid,jsonb",
 "crm_close_deal_atomic": "uuid,uuid,uuid,uuid",
 "crm_create_order_atomic": "uuid,uuid,uuid,jsonb,jsonb",
 "crm_link_invoice_atomic": "uuid,uuid,uuid,text,text,text,jsonb",
 "crm_apply_goals_atomic": "uuid,uuid,uuid,jsonb",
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
inject("account_contacts","INSERT",sql.SQL("NEW.name = 'Synthetic contact'"))
try:
    check(denied("crm_convert_lead_atomic",ORG,SELLER,l,details),"injected contact failure")
    check(counts()==before and query("SELECT status FROM public.leads WHERE id=%s",(l,))[0]=="Novo","lead rollback removes account and preserves status")
finally:
    uninject("account_contacts")
r=race(lambda:rpc("crm_convert_lead_atomic",ORG,SELLER,l,details),lambda:rpc("crm_convert_lead_atomic",ORG,SELLER,l,details))
check(all(x[0]=="ok" for x in r),"same lead concurrent replay succeeds")
a,b=r[0][1],r[1][1]
check({a["replayed"],b["replayed"]}=={True,False} and a["deal_id"]==b["deal_id"] and a["account_id"]==b["account_id"],"same lead one durable receipt")
check(query("SELECT d.value,d.stage,l.status FROM public.deals d CROSS JOIN public.leads l WHERE d.id=%s AND l.id=%s",(a["deal_id"],l))==(750,"qualification","Convertido"),"lead persisted value and final stage")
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
print(json.dumps({"status":"PASS","sha":sha,"postgres_major":16,"checks":len(passed),"passed":passed,"isolated":True,"production":False},ensure_ascii=False))
