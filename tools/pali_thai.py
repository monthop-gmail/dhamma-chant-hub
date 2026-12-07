#!/usr/bin/env python3
"""ปริวรรตบาลีอักษรโรมันเป็นอักษรไทยแบบคำอ่าน (สะกดด้วย ะ และ ั)

ใช้: python3 tools/pali_thai.py "Namo tassa bhagavato"
     python3 tools/pali_thai.py --sanskrit "prajñāpāramitā hṛdaya"   (รองรับ ś ṣ ṛ ai au ḥ)
หลัก: แบ่งพยางค์ก่อน พยัญชนะตัวแรกของกลุ่มพยัญชนะกลางคำเป็นตัวสะกดของพยางค์หน้า
กลุ่มพยัญชนะต้นพยางค์ใส่ยามักการ (๎) เช่น dve → เท๎ว, brahma → พ๎รัหมะ
"""
import re, sys

CONS = {"kh": "ข", "gh": "ฆ", "ch": "ฉ", "jh": "ฌ", "ṭh": "ฐ", "ḍh": "ฒ", "th": "ถ", "dh": "ธ", "ph": "ผ", "bh": "ภ",
        "k": "ก", "g": "ค", "ṅ": "ง", "c": "จ", "j": "ช", "ñ": "ญ", "ṭ": "ฏ", "ḍ": "ฑ", "ṇ": "ณ", "t": "ต", "d": "ท",
        "n": "น", "p": "ป", "b": "พ", "m": "ม", "y": "ย", "r": "ร", "l": "ล", "v": "ว", "s": "ส", "h": "ห", "ḷ": "ฬ", "ś": "ศ", "ṣ": "ษ"}
VOWELS = "aāiīuūeoṛ"
SKT_WORDS = {"oṁ": "โอม", "hūṁ": "หูม"}   # คำที่ไทยอ่านตามธรรมเนียม
ASPIRABLE = "kgcjṭḍtdpb"


def phonemes(word, skt=False):
    out, i = [], 0
    while i < len(word):
        ch = word[i]
        if skt and word[i:i + 2] in ("ai", "au"): out.append(("V", word[i:i + 2])); i += 2
        elif ch in VOWELS: out.append(("V", ch)); i += 1
        elif ch in "ṁṃ": out.append(("M", "ṁ")); i += 1
        elif ch == "ḥ": out.append(("M", "ḥ")); i += 1
        elif ch in ASPIRABLE and i + 1 < len(word) and word[i + 1] == "h": out.append(("C", ch + "h")); i += 2
        elif ch in CONS: out.append(("C", ch)); i += 1
        else: raise ValueError(f"อักขระที่ไม่รู้จัก {ch!r} ในคำ {word!r}")
    return out


def syllables(word, skt=False):
    ph, syls, onset, i = phonemes(word, skt), [], [], 0
    while i < len(ph):
        kind, val = ph[i]
        if kind == "C": onset.append(val); i += 1; continue
        if kind == "M": raise ValueError(f"นิคหิตไม่มีสระนำ ในคำ {word!r}")
        vowel, coda = val, None; i += 1
        if i < len(ph) and ph[i][0] == "M": coda = ph[i][1]; i += 1
        else:
            j = i
            while j < len(ph) and ph[j][0] == "C": j += 1
            n = j - i
            # สันสกฤต: ว ไม่เป็นตัวสะกด (กัน "ัว" ถูกอ่านเป็นสระอัว) ให้ควบกับพยัญชนะถัดไปแทน
            if (n >= 2 or (n == 1 and j == len(ph))) and not (skt and ph[i][1] == "v" and n >= 2): coda = ph[i][1]; i += 1
        syls.append((onset, vowel, coda)); onset = []
    if onset: raise ValueError(f"พยัญชนะท้ายคำไม่มีสระ ในคำ {word!r}")
    return syls


def render(syl):
    onset, v, coda = syl
    o = "๎".join(CONS[c] for c in onset) if onset else "อ"
    k = "" if coda is None else {"ṁ": "ง", "ḥ": "ห์"}.get(coda) or CONS[coda]
    if v == "a":
        if coda == "ḥ": return o + "ะห์"          # วิสรรคะ: นะมะห์
        if coda == "r": return o + "รร"           # ร หัน: สรรวะ ธรรมะ
        return o + ("ั" + k if k else "ะ")
    if v == "ṛ": return (o if onset else "") + "ฤ" + k
    if v == "ai": return "ไ" + o + k
    if v == "au": return "เ" + o + "า" + k
    if v == "e": return "เ" + o + k
    if v == "o": return "โ" + o + k
    return o + {"ā": "า", "i": "ิ", "ī": "ี", "u": "ุ", "ū": "ู"}[v] + k


def word_to_thai(word, skt=False):
    if skt and word in SKT_WORDS: return SKT_WORDS[word]
    syls = syllables(word, skt)
    if skt and syls and syls[-1][2] == "ṁ": syls[-1] = (syls[-1][0], syls[-1][1], "m")   # อนุสวารท้ายคำอ่านเป็น ม
    return "".join(render(s) for s in syls)


def to_thai(text, sanskrit=False):
    t = text.lower().replace("ṃ", "ṁ")
    if sanskrit: t = t.replace("-", " ").replace("|", " ")   # ขีดคั่นคำสมาส = เว้นวรรคในคำอ่าน
    t = re.sub(r"[“”‘’\"']", "", t)                 # เครื่องหมายคำพูด: ติ ที่ตามมาจะติดกับคำหน้า
    t = t.replace("…pe…", " …เปฯ… ").replace("—", " ")
    t = re.sub(r"[,;:]", " ", t)
    t = re.sub(r"[.?!]", " ฯ ", t)
    out = []
    for tok in t.split():
        out.append(tok if re.fullmatch(r"[ฯ…เป]+", tok) else word_to_thai(tok, sanskrit))
    return re.sub(r"\s+", " ", " ".join(out)).strip()


if __name__ == "__main__":
    args = sys.argv[1:]
    skt = "--sanskrit" in args
    print(to_thai(" ".join(a for a in args if a != "--sanskrit"), skt))
