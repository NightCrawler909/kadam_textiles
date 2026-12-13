"""Produce a transaction for an EMPTY Supabase business schema. Never edits SQLite.
Usage: python -X utf8 supabase/scripts/export_legacy.py backup.sqlite3 admin-uuid output-dir
Review generated SQL, apply once, then compare verification.json with remote rows.
Amounts in legacy SQLite are thousandths, not floating-point numbers.
"""
import hashlib,json,sqlite3,sys,uuid
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace
source,owner,destination=sys.argv[1:]
uuid.UUID(owner)
out=Path(destination);out.mkdir(parents=True,exist_ok=True)
c=sqlite3.connect(f'file:{Path(source).resolve().as_posix()}?mode=ro',uri=True);c.row_factory=sqlite3.Row
def rows(t):return [dict(r) for r in c.execute('select * from '+t+' order by id')]
def quantity(v):return None if v is None else str(Decimal(v)/1000)
def literal(v):
 if v is None:return 'NULL'
 if isinstance(v,bool):return 'true' if v else 'false'
 if isinstance(v,(int,float)):return str(v)
 return "'"+str(v).replace("'","''")+"'"
sql=["begin; lock table outward_entries in access exclusive mode;", "do $$ begin if exists(select 1 from outward_entries) then raise exception 'Import requires an empty business schema';end if;end $$;"]
expected={}
def insert(table,data):
 expected.setdefault(table,[]).append(data)
 sql.append(f"insert into {table} ({','.join(data)}) values ({','.join(literal(v) for v in data.values())});")
entries=rows('outward_entries');items=rows('outward_items');passes=rows('gate_pass_details');passitems=rows('gate_pass_items')
for e in entries:
 for k in ['created_at','updated_at','deleted_at']:
  if e[k]:e[k]=e[k].replace(' ','T')+'+00:00'
 insert('outward_entries',{**e,'created_by':owner,'updated_by':owner,'request_id':str(uuid.uuid5(uuid.NAMESPACE_URL,'kadam-legacy-outward:'+str(e['id']))),'request_payload':'{}','combined_intent':False})
for i in items:insert('outward_items',{**i,**{d:quantity(i[d]) for d in ['nos','meter','weight']},'active':True})
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'backend'))
from app.pdf.gate_pass import render_pdf
pdfs=[]
for g in passes:
 snapshot=json.loads(g['snapshot']);group=[i for i in passitems if i['gate_pass_id']==g['id']]
 pdf=render_pdf(snapshot,[{**i,'quantity':quantity(i['quantity'])} for i in group]);pdfpath=out/f"legacy-{g['id']}.pdf";pdfpath.write_bytes(pdf)
 pdfs.append({'pass_id':g['id'],'path':str(pdfpath),'sha256':hashlib.sha256(pdf).hexdigest()})
 insert('gate_pass_details',{**g,'created_at':g['created_at'].replace(' ','T')+'+00:00','created_by':owner,'request_id':str(uuid.uuid5(uuid.NAMESPACE_URL,'kadam-legacy-pass:'+str(g['id']))),'pdf_storage_path':f"gate-passes/{g['id']}.pdf",'pdf_ready':False})
 for i in group:
  matches=[o for o in items if o['entry_id']==g['entry_id'] and o['serial_number']==i['serial_number']]
  assert len(matches)==1 and matches[0]['description']==i['description'],'Ambiguous historical item mapping: manual review required'
  original=matches[0]
  insert('gate_pass_items',{**i,'quantity':quantity(i['quantity']),'outward_item_id':original['id'],**{'original_'+d:quantity(original[d]) for d in ['nos','meter','weight']}})
 sql.append(f"select app_private.recalculate({g['id']});")
company=rows('company_settings')[0]
for k in ['confirmed','use_logo']:company[k]=bool(company[k])
sql.append('update company_settings set '+','.join(k+'='+literal(v) for k,v in company.items() if k!='id')+' where id=1;')
prefs=rows('app_settings')[0];prefs['shared_numbering']=bool(prefs['shared_numbering'])
sql.append('update application_settings set '+','.join(k+'='+literal(v) for k,v in prefs.items() if k!='id')+' where id=1;')
for table in expected:sql.append(f"select setval(pg_get_serial_sequence('{table}','id'),greatest(coalesce((select max(id) from {table}),0),1),exists(select 1 from {table}));")
manifest={'source_sha256':hashlib.sha256(Path(source).read_bytes()).hexdigest(),'counts':{t:len(v) for t,v in expected.items()},'pdfs':pdfs}
sql.append("insert into audit_logs(actor_id,event_type,after_values) values ("+literal(owner)+",'legacy_import',"+literal(json.dumps(manifest))+"::jsonb);")
sql.append('commit;')
(out/'import.sql').write_text('\n'.join(sql),encoding='utf-8');(out/'verification.json').write_text(json.dumps(expected,ensure_ascii=False,indent=2),encoding='utf-8');(out/'manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
print(json.dumps(manifest))
