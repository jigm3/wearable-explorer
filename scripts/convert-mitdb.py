"""Convert MIT-BIH Arrhythmia Database records into compact files Pulse can read.

Run with an isolated interpreter so nothing in data/ can shadow a module:

    python3 -I scripts/convert-mitdb.py            # every record found in data/physionet/

Inputs: data/physionet/NNN.{hea,dat,atr} (download with scripts/fetch-physionet.sh).
Outputs:
  data/mitdb/NNN.ecg.gz               every record, full 30 min (gitignored; used by scripts/validate-ecg.ts)
  tests/fixtures/mitdb/NNN.ecg.gz     the FIXTURE_RECORDS subset (committed; used by the regression test)
  src/ecg/excerpts/NNN.json           60 s excerpts shown in the ECG lab (committed)

.ecg.gz layout (gzip of): one JSON header line, then the MLII lead (V5 for records 102
and 104, which have no MLII) as int8 sample-to-sample differences of the raw ADC values; a difference
outside -127..127 is written as the byte -128 followed by the value as int16 little-endian.
Header: {record, fs, gain, baseline, lead, n, first, beats: [sample...], symbols: "NNV...",
vf: [[start, end]...]} where vf lists ventricular flutter/fibrillation episodes ('[' to ']'),
which ANSI/AAMI EC57 excludes from QRS-detection scoring.
where `first` is the first raw ADC value and beats are the reference beat annotations.

Source: Moody GB, Mark RG. MIT-BIH Arrhythmia Database (v1.0.0). PhysioNet (2005).
https://doi.org/10.13026/C2F305 . Open Data Commons Attribution License v1.0.
"""
import gzip
import json
import os
import struct
import sys
import warnings

import numpy as np
import wfdb

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'data', 'physionet')
OUT_ALL = os.path.join(ROOT, 'data', 'mitdb')
OUT_FIX = os.path.join(ROOT, 'tests', 'fixtures', 'mitdb')
OUT_EXC = os.path.join(ROOT, 'src', 'ecg', 'excerpts')

# Beat annotation codes (wfdb / ANSI-AAMI EC57). Everything else (rhythm changes, noise,
# comments, ventricular flutter waves "!") is not a beat and is not scored.
BEAT_CODES = set('NLRBAaJSVrFejnE/fQ?')
FIXTURE_RECORDS = ['100', '101', '105', '106', '108', '119', '200', '203', '208', '213', '221', '233']
# 60 s excerpts for the app: clean sinus rhythm, ventricular bigeminy, PVCs and fusion beats.
EXCERPTS = {'100': (60, 'Normal sinus rhythm'), '119': (300, 'Ventricular bigeminy (every other beat premature)'),
            '208': (120, 'Frequent premature ventricular and fusion beats')}


def read(rec):
    path = os.path.join(RAW, rec)
    # The legacy names still work in wfdb 6.2 (with a deprecation warning) and keep the
    # digital-sample keyword this script relies on.
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', DeprecationWarning)
        r = wfdb.rdrecord(path, physical=False)
        a = wfdb.rdann(path, 'atr')
    return r, a


def encode(x):
    out = bytearray()
    prev = int(x[0])
    for v in x[1:]:
        d = int(v) - prev
        prev = int(v)
        if -127 <= d <= 127:
            out += struct.pack('<b', d)
        else:
            out += struct.pack('<bh', -128, d)
    return bytes(out)


def convert(rec):
    r, a = read(rec)
    # MLII where the record has it (record 114 stores it second); 102 and 104 have no MLII, so V5.
    lead = r.sig_name.index('MLII') if 'MLII' in r.sig_name else 0
    x = r.d_signal[:, lead].astype(np.int32)
    beats, symbols, excluded, open_at = [], [], [], None
    for s, sym in zip(a.sample, a.symbol):
        if sym in BEAT_CODES:
            beats.append(int(s))
            symbols.append(sym)
        elif sym == '[':  # start of ventricular flutter/fibrillation
            open_at = int(s)
        elif sym == ']' and open_at is not None:
            excluded.append([open_at, int(s)])
            open_at = None
    if open_at is not None:
        excluded.append([open_at, int(len(x))])
    header = {
        'record': rec, 'fs': float(r.fs), 'gain': float(r.adc_gain[lead]), 'baseline': int(r.baseline[lead]),
        'lead': r.sig_name[lead], 'n': int(len(x)), 'first': int(x[0]), 'beats': beats, 'symbols': ''.join(symbols),
        'vf': excluded,
    }
    blob = gzip.compress(json.dumps(header, separators=(',', ':')).encode() + b'\n' + encode(x), 9, mtime=0)
    return header, x, blob


def main():
    recs = sys.argv[1:] or sorted(f[:-4] for f in os.listdir(RAW) if f.endswith('.dat'))
    for d in (OUT_ALL, OUT_FIX, OUT_EXC):
        os.makedirs(d, exist_ok=True)
    for rec in recs:
        header, x, blob = convert(rec)
        with open(os.path.join(OUT_ALL, rec + '.ecg.gz'), 'wb') as f:
            f.write(blob)
        if rec in FIXTURE_RECORDS:
            with open(os.path.join(OUT_FIX, rec + '.ecg.gz'), 'wb') as f:
                f.write(blob)
        if rec in EXCERPTS:
            start_s, label = EXCERPTS[rec]
            fs = header['fs']
            i0, i1 = int(start_s * fs), int((start_s + 60) * fs)
            uv = [int(round((int(v) - header['baseline']) / header['gain'] * 1000)) for v in x[i0:i1]]
            ex = {
                'record': rec, 'label': label, 'lead': header['lead'], 'fs': fs, 'startS': start_s, 'unit': 'µV',
                'samples': uv,
                'beats': [b - i0 for b in header['beats'] if i0 <= b < i1],
                'symbols': ''.join(s for b, s in zip(header['beats'], header['symbols']) if i0 <= b < i1),
                'source': 'MIT-BIH Arrhythmia Database v1.0.0 (Moody & Mark), PhysioNet, ODC-By 1.0, https://doi.org/10.13026/C2F305',
            }
            with open(os.path.join(OUT_EXC, rec + '.json'), 'w') as f:
                json.dump(ex, f, separators=(',', ':'))
        print(f"{rec}: {header['lead']} {header['n']} samples, {len(header['beats'])} beats, {len(blob)} bytes")


if __name__ == '__main__':
    main()
