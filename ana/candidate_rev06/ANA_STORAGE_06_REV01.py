"""ANA-06: private offline archive contract. No network or production calls."""
import csv, gzip, hashlib, json, os, re, sqlite3, tempfile
from pathlib import Path
from datetime import datetime

SCHEMA = "nivel-rdgv.ana.observation-version.v1"
ROOT = Path(__file__).resolve().parents[2]
PRODUCTS = {
 "HidroSerieChuva","HidroSerieCotas","HidroSerieCurvaDescarga",
 "HidroSerieGranulometria","HidroSeriePerfilTransversal","HidroSerieQA",
 "HidroSerieResumoDescarga","HidroSerieSedimentos","HidroSerieVazao",
 "HidroinfoanaSerieTelemetricaAdotada","HidroinfoanaSerieTelemetricaDetalhada",
 "HidrosatSerieDados"}
TELE = {p for p in PRODUCTS if p.startswith("Hidroinfoana")}
def enc(x): return json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(",",":"),allow_nan=False).encode("utf-8")
def sha(b): return hashlib.sha256(b).hexdigest()
def read(p): return json.loads(p.read_text(encoding="utf-8-sig"))
def digest(p): return {"sha256":sha(p.read_bytes()),"bytes":p.stat().st_size}
def gz(b): return gzip.compress(b,mtime=0)
def safe(s):
    if not isinstance(s,str) or not s or not re.fullmatch(r"[A-Za-z0-9_-]+",s): raise ValueError("unsafe partition")
    return s
def immutable(p,b):
    p.parent.mkdir(parents=True,exist_ok=True)
    if p.exists():
        if p.read_bytes()!=b: raise ValueError("immutable conflict: "+str(p))
        return
    # Same filesystem, publish without overwrite. No concurrent writer supported.
    fd,tmp=tempfile.mkstemp(dir=p.parent,prefix=".ana06-")
    try:
        with os.fdopen(fd,"wb") as f: f.write(b); f.flush(); os.fsync(f.fileno())
        # Exclusive create; manifest committed only after all verified dependencies.
        # Windows rename does not replace existing target.
        if os.name=="nt": os.rename(tmp,p)
        else: os.link(tmp,p)
        if p.read_bytes()!=b: raise ValueError("readback mismatch")
    finally:
        if os.path.exists(tmp): os.unlink(tmp)
def source_contracts(root=ROOT):
    cat=read(root/"docs/ANA/02_CATALOGO_ROTAS_ANA_REV02.json")
    apis={}
    for path in (root/"originais/BANCO_MESTRE_ANA/catalogo/openapi").glob("OPENAPI_*.json"):
        api=read(path); ver="V"+path.name.split("_")[1][1:]
        apis[ver]=(api,path)
    out={}
    for p in sorted(PRODUCTS):
        routes=[]
        for op in cat["operations"]:
            if op["path"].split("/")[-2]!=p: continue
            api,path=apis[op["version"]]
            original=api["paths"][op["path"]]["get"]
            response=original["responses"]["200"]["content"]["*/*"]["schema"]
            assert response["$ref"]=="#/components/schemas/Devolucao"
            schema=api["components"]["schemas"]["Devolucao"]
            assert schema["properties"]["items"]=={"type":"object"}
            routes.append({"version":op["version"],"path":op["path"],"parameters":original.get("parameters",[]),
                           "responses":original["responses"],"openapi_sha256":digest(path)["sha256"],"envelope":schema})
        assert {x["version"] for x in routes}==({"V1","V2"} if p in TELE else {"V1"})
        out[p]={"source":"ANA","namespace":"HIDROSAT" if p=="HidrosatSerieDados" else "HIDRO",
                "product":p,"preferred":"V2" if p in TELE else "V1","max_stations":10 if p in TELE else 1,
                "max_days":30 if p in TELE else 366,"routes":routes,
                "schema":SCHEMA,"native_fields":"NOT_VERIFIED","native_identity_mapping":"NOT_VERIFIED",
                "payload":"lossless JSON object; all original fields including null; no fabricated units or timestamps",
                "identity":["source","namespace","station","product","variable","instant_or_event"],
                "timezone":"NOT_VERIFIED; keep original; UTC only after provenance",
                "normal_format":"NOT_VERIFIED; fixture JSONL.gz only"}
    return out
def verify_predecessor(root=ROOT):
    a=root/"originais/BANCO_MESTRE_ANA/matrizes/ANA-05"
    j=read(a/"ACEITE_MATERIAL_ANA05_REV01.json")
    assert j["result"]=="PASS_MATERIAL_MATRIZ" and set(j["products"])==PRODUCTS
    for n,v in j["outputs"].items(): assert digest(a/n)==v,n
    for n,h in j["source_hashes"].items(): assert digest(root/n)["sha256"]==h,n
    with (a/"MATRIZ_ESTACAO_PRODUTO_ANA05_REV01.csv").open(encoding="utf-8-sig",newline="") as f:
        assert sum(1 for _ in csv.DictReader(f))==13524
    return {"acceptance":digest(a/"ACEITE_MATERIAL_ANA05_REV01.json"),"outputs":j["outputs"],"source_hash_count":len(j["source_hashes"])}
def check_row(row,product):
    if set(row)!={"source","namespace","station","product","variable","instant_or_event","year","payload","fixture"}: raise ValueError("invalid normalized envelope")
    if row["source"]!="ANA" or row["product"]!=product or row["fixture"] is not True: raise ValueError("fixture only; no real ingestion approved")
    if row["namespace"]!=("HIDROSAT" if product=="HidrosatSerieDados" else "HIDRO"): raise ValueError("namespace mismatch")
    for x in ("station","namespace","product","year"): safe(row[x])
    for x in ("variable","instant_or_event"):
        if not isinstance(row[x],str) or not row[x]: raise ValueError("missing identity")
    if not isinstance(row["payload"],dict): raise ValueError("missing payload")
    if not re.fullmatch(r"[0-9]{4}|UNKNOWN",row["year"]): raise ValueError("invalid year")
def batch(archive,product,version,captured,period,raw,rows,http,app,stations):
    if product not in PRODUCTS or version not in ({"V1","V2"} if product in TELE else {"V1"}): raise ValueError("route")
    dt=datetime.fromisoformat(captured)
    if dt.utcoffset() is None: raise ValueError("capture offset required")
    if not isinstance(raw,bytes): raise ValueError("raw bytes required")
    if not isinstance(http,int) or not isinstance(app,str): raise ValueError("status")
    stations=sorted(set(safe(s) for s in stations))
    if not stations or len(stations)>(10 if product in TELE and version=="V2" else 1): raise ValueError("station batch limit")
    start,end=map(datetime.fromisoformat,period)
    if not 0 <= (end-start).days < (30 if product in TELE else 366): raise ValueError("window")
    # Fixture adapter verifies complete raw items, never projects a guessed official schema.
    body=json.loads(raw)
    if not isinstance(body,dict) or body.get("items")!=[r["payload"] for r in rows]: raise ValueError("raw-normalized mismatch")
    if rows and (http!=200 or not app.startswith("200")): raise ValueError("non-success cannot contain admitted rows")
    for row in rows:
        check_row(row,product)
        if row["station"] not in stations: raise ValueError("unexpected station")
    rawhash=sha(raw); rawpath="raw/"+rawhash+".json.gz"
    immutable(archive/rawpath,gz(raw))
    group={}
    for row in rows:
        key=(row["year"],row["station"])
        group.setdefault(key,[]).append(row)
    parts=[]
    for (year,station),records in sorted(group.items()):
        b=gz(b"".join(enc(row)+b"\n" for row in records))
        p=f"normalized/{product}/{year}/{station}/{sha(b)}.jsonl.gz"
        immutable(archive/p,b)
        parts.append({"path":p,**digest(archive/p),"records":len(records)})
    m={"schema":SCHEMA,"fixture":True,"source":"ANA","product":product,"version":version,
       "captured_at":captured,"period":period,"stations":stations,"http":http,"app":app,
       "raw":{"path":rawpath,"sha256_uncompressed":rawhash,"bytes_uncompressed":len(raw),**digest(archive/rawpath)},
       "partitions":parts,"records":len(rows),"readback":True}
    p=archive/"manifests"/(sha(enc(m))+".json")
    immutable(p,enc(m)); return p
def rebuild(archive,db,migration):
    # A new local staging database only. Never point at the synchronized archive.
    archive=archive.resolve(); db=db.resolve()
    if db.exists() or archive in db.parents: raise ValueError("new local database required")
    manifests=[]
    for p in (archive/"manifests").glob("*.json"):
        b=p.read_bytes()
        if sha(b)!=p.stem: raise ValueError("manifest hash")
        m=json.loads(b); manifests.append((m,p.stem))
    manifests.sort(key=lambda x:(datetime.fromisoformat(x[0]["captured_at"]),x[1]))
    con=sqlite3.connect(db)
    try:
        con.executescript(migration.read_text(encoding="utf-8-sig"))
        with con:
            for m,mid in manifests:
                if m["fixture"] is not True or m["source"]!="ANA": raise ValueError("segregation")
                def verified(entry):
                    p=(archive/entry["path"]).resolve()
                    if archive not in p.parents or digest(p)!={k:entry[k] for k in ("sha256","bytes")}: raise ValueError("file integrity")
                    return gzip.decompress(p.read_bytes())
                rb=verified(m["raw"])
                if sha(rb)!=m["raw"]["sha256_uncompressed"] or len(rb)!=m["raw"]["bytes_uncompressed"]: raise ValueError("raw integrity")
                rows=[]
                for part in m["partitions"]:
                    rr=[json.loads(x) for x in verified(part).splitlines()]
                    if len(rr)!=part["records"]: raise ValueError("partition count")
                    rows+=rr
                if len(rows)!=m["records"] or sorted(enc(r["payload"]) for r in rows)!=sorted(enc(x) for x in json.loads(rb)["items"]): raise ValueError("restore mismatch")
                con.execute("INSERT INTO batches VALUES(?,?,?,?)",(mid,m["captured_at"],m["records"],enc(m)))
                for i,r in enumerate(rows):
                    check_row(r,m["product"])
                    key=sha(enc([r[x] for x in ("source","namespace","station","product","variable","instant_or_event")]))
                    payload=enc(r["payload"]); h=sha(payload)
                    prev=con.execute("SELECT revision,payload_sha FROM revisions WHERE identity=? ORDER BY revision DESC LIMIT 1",(key,)).fetchone()
                    rev=prev[0] if prev and prev[1]==h else (prev[0]+1 if prev else 1)
                    if not prev or prev[1]!=h:
                        con.execute("INSERT INTO revisions VALUES(?,?,?,?,?,?)",(key,rev,h,payload,m["captured_at"],enc(r)))
                    con.execute("INSERT INTO lineage VALUES(?,?,?,?)",(mid,i,key,rev))
            assert con.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
            assert not con.execute("PRAGMA foreign_key_check").fetchall()
        return {t:con.execute("SELECT count(*) FROM "+t).fetchone()[0] for t in ("batches","revisions","lineage")}
    except Exception:
        con.close(); db.unlink(missing_ok=True); raise
    finally: con.close()
