"""Condense a BACI release into two Parquet files small enough for the repository (see archive/source/README.md).
    python3 tools/trade/condense_baci.py BACI_HS12_V202601.zip archive/source
Every country pair and year by HS chapter (value only), and every HS6 code of chapter 27 (fuels) with its tonnes."""
import os
import re
import sys
import zipfile

import polars as pl


def main(src, out):
    z = zipfile.ZipFile(src)
    ver = re.search(r'V(\d{6})', src).group(1)
    cc = pl.read_csv(z.read(next(n for n in z.namelist() if 'country_codes' in n)), infer_schema_length=0)
    iso = {int(r['country_code']): r['country_iso3'] if r['country_iso3'] != 'S19' else 'TWN' for r in cc.iter_rows(named=True)}
    chapters, fuels = [], []
    for n in sorted(x for x in z.namelist() if re.search(r'_Y\d{4}_', x)):
        y = int(re.search(r'_Y(\d{4})_', n).group(1))
        d = pl.read_csv(z.read(n), schema_overrides={'k': pl.Utf8, 'q': pl.Utf8, 'v': pl.Utf8}).select(
            pl.lit(y).cast(pl.Int16).alias('year'), pl.col('i').replace_strict(iso, return_dtype=pl.Utf8).alias('exporter'), pl.col('j').replace_strict(iso, return_dtype=pl.Utf8).alias('importer'), pl.col('k').str.zfill(6).alias('hs6'),
            pl.col('v').str.strip_chars().cast(pl.Float64, strict=False).alias('usd_thousand'), pl.col('q').str.strip_chars().cast(pl.Float64, strict=False).alias('tonnes'))
        chapters.append(d.with_columns(pl.col('hs6').str.slice(0, 2).alias('chapter')).group_by('year', 'exporter', 'importer', 'chapter').agg(pl.col('usd_thousand').sum().round(0).cast(pl.Int64)))
        fuels.append(d.filter(pl.col('hs6').str.starts_with('27')))
        print(y, d.height, flush=True)
    key = ['chapter', 'year', 'exporter', 'importer']
    for name, t in ((f'baci_{ver}_chapters', pl.concat(chapters).sort(key)), (f'baci_{ver}_fuels', pl.concat(fuels).sort('hs6', 'year', 'exporter', 'importer'))):
        p = os.path.join(out, name + '.parquet')
        t.with_columns(pl.col(pl.Utf8).cast(pl.Categorical)).write_parquet(p, compression='zstd', compression_level=19)
        print(p, t.height, 'rows', round(os.path.getsize(p) / 1e6, 1), 'MB; total $tn by year', {r[0]: round(r[1] / 1e9, 2) for r in t.group_by('year').agg(pl.col('usd_thousand').sum()).sort('year').iter_rows()})


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
