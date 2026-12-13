#!/usr/bin/env python3
"""Build TenderPing's tender extract from TenderKite's nightly backup.

Opens the backup read-only (immutable) and writes only open tenders, with only
the columns TenderPing needs, to a small SQLite file. It never touches the live
TenderKite database and copies no user, lead or billing tables.
"""
import os, re, sqlite3, sys, datetime

SRC = os.environ.get("TK_BACKUP", "/var/backups/sites/tenders/app-latest.sqlite3")
DST = os.environ.get("TP_TENDERS_DB", "/opt/tenderping/data/tenders.sqlite3")
SOURCES = {"ted": "ted", "sam_api": "sam.gov", "sam_extract": "sam.gov",
           "find_a_tender": "find-a-tender", "contracts_finder": "contracts-finder",
           "cvpis": "cvpis", "austender": "austender"}

def codes(value):
    return ",".join(p for p in re.split(r"[\s,|;]+", value or "") if p)

def main():
    src_path = os.path.realpath(SRC)
    src = sqlite3.connect("file:" + src_path + "?mode=ro&immutable=1", uri=True)
    today = datetime.date.today().isoformat()
    tmp = DST + ".tmp"
    if os.path.exists(tmp):
        os.remove(tmp)
    out = sqlite3.connect(tmp)
    out.execute("""CREATE TABLE tenders(id TEXT PRIMARY KEY, title TEXT, buyer TEXT, summary TEXT,
      value_amount REAL, value_currency TEXT, deadline TEXT, url TEXT, country TEXT, region TEXT,
      bloc TEXT, status TEXT, source TEXT, cpv TEXT, naics TEXT, keywords TEXT, published_at TEXT)""")
    rows = src.execute("""SELECT id, source, COALESCE(NULLIF(title_en,''), title), buyer, country, category,
        published, substr(deadline,1,10), value, currency, COALESCE(NULLIF(url,''), doc_url),
        substr(COALESCE(NULLIF(summary_en,''), summary, ''), 1, 600), cpv, cpv_desc, naics, naics_desc
      FROM tenders WHERE deadline >= ? AND title IS NOT NULL AND title != ''""", (today,))
    n = 0
    batch = []
    for (tid, source, title, buyer, country, category, published, deadline, value, currency, url,
         summary, cpv, cpv_desc, naics, naics_desc) in rows:
        country = (country or "").upper()
        bloc = country if country in ("US", "GB", "AU") else "EU"
        # TenderKite has no sub-national region. US federal and UK notices are treated as nationwide.
        region = "nationwide" if bloc in ("US", "GB", "AU") else ""
        kw = ",".join(k for k in [category or "", (cpv_desc or "")[:200], (naics_desc or "")[:200]] if k)
        batch.append(("tk-%d" % tid, title, buyer or "", summary or "", value, currency, deadline, url or "",
                      country, region, bloc, "open", SOURCES.get(source or "", "sam.gov"), codes(cpv), codes(naics),
                      kw, published or ""))
        if len(batch) >= 5000:
            out.executemany("INSERT OR REPLACE INTO tenders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", batch)
            n += len(batch); batch = []
    out.executemany("INSERT OR REPLACE INTO tenders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", batch)
    n += len(batch)
    out.execute("CREATE INDEX tenders_deadline ON tenders(deadline)")
    out.commit()
    out.execute("VACUUM")
    out.close()
    src.close()
    os.replace(tmp, DST)
    print("extracted %d open tenders from %s" % (n, os.path.basename(src_path)))

if __name__ == "__main__":
    sys.exit(main())
