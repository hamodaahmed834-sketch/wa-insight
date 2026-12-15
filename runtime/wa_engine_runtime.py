#!/usr/bin/env python3
"""WA relationship-intelligence runtime (Python, stdlib only).

Loads wa-engine-model.json and runs it outside the web page:

    from wa_engine_runtime import Engine
    eng = Engine.from_file("wa-engine-model.json")
    rep = eng.analyze_text(open("chat.txt", encoding="utf-8").read())   # full report
    eng.classify("انا مبسوط النهارده")                                       # one sentence
    eng.analyze_text(txt, mode="window")                                # 10-message context

Command line:
    python3 wa_engine_runtime.py wa-engine-model.json chat.txt [--mode window] [--json]
"""
import json
import math
import re
import sys
from datetime import datetime, timezone

VERSION = "1.0.0"


def rnd(x, n=0):
    """Round half up, exactly like JavaScript's Math.round, so both runtimes agree."""
    if x is None:
        return None
    f = 10 ** n
    return math.floor(float(x) * f + 0.5) / f

# ---------------------------------------------------------------- normalise
AR_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
_MARKS = "\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069\u00a0\ufeff\u061c\u0640"
MARKS = dict.fromkeys(map(ord, _MARKS), None)
DIAC = re.compile("[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]")
LETTER_MAP = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ة": "ه",
                            "ؤ": "و", "ئ": "ي", "گ": "ك", "ڤ": "ف", "پ": "ب", "چ": "ج"})
FRANCO = {"2": "ء", "3": "ع", "4": "ث", "5": "خ", "6": "ط", "7": "ح", "8": "ق", "9": "ص"}
TOKEN_RE = re.compile(r"[A-Za-z\u0600-\u06FF0-9]+")
LATIN_RE = re.compile(r"[A-Za-z]")
EMOJI_RE = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\u2190-\u21FF\uFE0F\u2764\u2665\u2666]")
STRETCH = re.compile(r"(.)\1{1,}")
NEGATORS = {"مش", "ما", "لا", "بلاش", "مفيش", "ابدا", "ولا", "مب", "غير"}


def clean(t):
    return DIAC.sub("", t.translate(MARKS).translate(AR_DIGITS))


def norm_token(t):
    return t.lower().translate(LETTER_MAP)


def collapse(t):
    return STRETCH.sub(r"\1", t)


def franco(t):
    if not LATIN_RE.search(t):
        return None
    hit = False
    out = []
    for ch in t:
        if ch in FRANCO:
            out.append(FRANCO[ch]); hit = True
        else:
            out.append(ch)
    return "".join(out) if hit else None


def tokenize(text):
    t = clean(text)
    raw = TOKEN_RE.findall(t)
    match = []
    for tok in raw:
        b = norm_token(tok)
        match.append(b)
        c = collapse(b)
        if c != b:
            match.append(c)
        f = franco(b)
        if f:
            match.append(f)
            fc = collapse(f)
            if fc != f:
                match.append(fc)
    return raw, match, EMOJI_RE.findall(t)


SUB_MIN_N, SUB_MAX_N = 3, 6


def subword_ngrams(word):
    """Character n-grams of one word, boundary markers included. Mirrors wa_engine/subword_model.py."""
    w = "<" + word + ">"
    out = set()
    for n in range(SUB_MIN_N, SUB_MAX_N + 1):
        for i in range(len(w) - n + 1):
            out.add(w[i:i + n])
    return out


def subword_tokens(tokens):
    out = []
    for t in tokens:
        out.extend(sorted(subword_ngrams(t)))
    return out


def laughter(t):
    t = clean(t).lower()
    return ("ههه" in t) or ("هاها" in t) or any(k in t for k in ("lol", "lmao", "😂", "🤣", "hahaha", "hehe"))


def ngrams(tokens, maxn=3):
    out = set()
    n = len(tokens)
    for i in range(n):
        for k in range(1, maxn + 1):
            if i + k <= n:
                out.add(" ".join(tokens[i:i + k]))
    return out


# ---------------------------------------------------------------- parse
RE_AR = re.compile(r"^(\d{1,2})/(\d{1,2})/(\d{2,4})،\s*(\d{1,2}):(\d{2})\s*([صم])\s*-\s?(.*)$")
RE_EN = re.compile(r"^\[(\d{1,2})/(\d{1,2})/(\d{2,4}),\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])\]\s?(.*)$")
SYSTEM = ["مشفرة تمامًا", "ضمن جهات الاتصال", "ذاتية الاختفاء", "المؤقِّت التلقائي", "المؤقت التلقائي",
          "رفعت الحظر", "قامت بإضافتك", "قام بإضافتك", "أضافك", "أنشأ هذا الكروب",
          "end-to-end encrypted", "messages and calls are end-to-end", "you blocked this person",
          "you unblocked this person", "created group", "added you", "changed the subject",
          "changed this group's icon", "joined using this group's invite link", "معرفة المزيد",
          "تعرّف على المزيد"]
PLACEHOLDER = ["تم استبعاد الوسائط", "تم استبعاد الوساي", "sticker omitted", "image omitted", "video omitted",
               "gif omitted", "audio omitted", "document omitted", "contact card omitted", "media omitted",
               "تم حذف هذه الرسالة", "this message was deleted",
               "you deleted this message", "فيديو تم استبعاده", "صورة تم استبعادها"]
# The «you deleted this message» line WhatsApp writes in Arabic: matched by shape, not by a stored
# copy of the sentence, so the parser still drops it and no chat line is kept in this file.
DELETED_RE = re.compile(r"حذفت\s+.{0,10}هذه\s+الرسالة")
EDIT = re.compile(r"<?\s*(?:‎)?\s*(?:تم تعديل هذه الرسالة|This message was edited)\s*>?", re.I)
PHONE = re.compile(r"^\+?[\d\s\-()]{7,20}$")
WS = re.compile(r"[ \t]+")
STRETCHED = re.compile(r"(.)\1{2,}")
_AR_ALL = "".join(chr(c) for c in range(0x0600, 0x0700))
_ALPHA_ALL = "".join(chr(c) for c in range(0x0041, 0x005B)) + "".join(chr(c) for c in range(0x0061, 0x007B)) + _AR_ALL
AR_STRIP = {ord(c): None for c in _AR_ALL}
LETTER_STRIP = {ord(c): None for c in _ALPHA_ALL}


class Msg:
    __slots__ = ("side", "ts", "dt", "text")

    def __init__(self, side, ts, dt, text):
        self.side, self.ts, self.dt, self.text = side, ts, dt, text


def _ts(y, mo, d, h, mi, se, ampm):
    y = int(y) + (2000 if int(y) < 100 else 0)
    h = int(h) % 12
    if ampm and ampm.lower() in ("pm", "م"):
        h += 12
    dt = datetime(y, int(mo), int(d), h, int(mi), int(se or 0), tzinfo=timezone.utc)
    return dt.timestamp(), dt.strftime("%Y-%m-%d %H:%M")


def parse_export(text):
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    order = "dmy"
    for ln in lines[:4000]:
        c = clean(ln)
        m = RE_AR.match(c.translate(AR_DIGITS)) or RE_EN.match(c)
        if m:
            a, b = int(m.group(1)), int(m.group(2))
            if a > 12:
                order = "dmy"; break
            if b > 12:
                order = "mdy"; break
    out, cur = [], None
    stats = {"system": 0, "media": 0, "messages": 0}
    for raw in lines:
        line = raw.translate(MARKS)
        if not line.strip():
            continue
        conv = line.translate(AR_DIGITS)
        m = RE_AR.match(conv)
        if m:
            d, mo, y = m.group(1), m.group(2), m.group(3)
            h, mi, se, ampm, rest = m.group(4), m.group(5), None, m.group(6), m.group(7)
        else:
            m = RE_EN.match(conv)
            if m:
                d, mo, y = m.group(1), m.group(2), m.group(3)
                h, mi, se, ampm, rest = m.group(4), m.group(5), m.group(6), m.group(7), m.group(8)
            else:
                if cur is not None:
                    cur.text += " " + line
                continue
        a, b = int(d), int(mo)
        dd, mm = (a, b) if order == "dmy" else (b, a)
        try:
            ts, iso = _ts(y, mm, dd, h, mi, se, ampm)
        except ValueError:
            ts, iso = _ts(y, dd, mm, h, mi, se, ampm)
        cur = None
        rest = rest.strip()
        low = rest.lower()
        if ":" not in rest or any(p in low for p in SYSTEM):
            stats["system"] += 1
            continue
        name, body = rest.split(":", 1)
        name = name.strip()
        if not name or len(name) > 64:
            stats["system"] += 1
            continue
        body = EDIT.sub("", body).strip()
        lowb = body.lower().strip().strip("<>= ")
        if not lowb or DELETED_RE.search(lowb) or any(lowb == p or (lowb.startswith(p) and len(lowb) <= len(p) + 3) for p in PLACEHOLDER):
            stats["media"] += 1
            continue
        cur = Msg(name, ts, iso, WS.sub(" ", body).strip())
        out.append(cur)
        stats["messages"] += 1
    return out, stats


# ---------------------------------------------------------------- features
MAX_GAP = 6 * 3600
EXCHANGE_GAP = 1800
WINDOW_SIZE = 10


class Engine:
    def __init__(self, model):
        self.m = model
        self.features = model["features"]
        self.fam = model["feature_families"]
        self.lex = model["lexicons"]
        # one index for every phrase in every lexicon and topic list: a single pass over
        # the message's n-grams finds all hits, which is what makes big exports fast
        self.index = {}
        for name, words in self.lex.items():
            for w in words:
                self.index.setdefault(w, []).append(name)
        self.topic_index = {}
        for topic, words in model.get("topics", {}).items():
            for w in words:
                self.topic_index.setdefault(w, []).append(topic)
        self.pol = {"pos": set(model.get("polarity", {}).get("pos", [])),
                    "neg": set(model.get("polarity", {}).get("neg", []))}
        self._prep()

    def _prep(self):
        """Fold standardisation into the weights so scoring is one dot product."""
        from operator import mul
        self._fast = {}
        for task, spec in self.m["tasks"].items():
            for mode, mod in spec["modes"].items():
                w = [wi / (si or 1.0) for wi, si in zip(mod["weights"], mod["std"])]
                c = mod["bias"] - sum(wi * mi / (si or 1.0) for wi, mi, si in
                                      zip(mod["weights"], mod["mean"], mod["std"]))
                self._fast[(task, mode)] = (w, c)
        cm = self.m["conversation_model"]
        w = [wi / (si or 1.0) for wi, si in zip(cm["weights"], cm["std"])]
        c = cm["bias"] - sum(wi * mi / (si or 1.0) for wi, mi, si in
                             zip(cm["weights"], cm["mean"], cm["std"]))
        self._fast[("conversation_model", "chat")] = (w, c)

    @classmethod
    def from_file(cls, path):
        with open(path, encoding="utf-8") as fh:
            return cls(json.load(fh))

    # -- lexicons
    def lex_hits(self, tokens, name):
        return [g for g in ngrams(tokens) if name in self.index.get(g, ())]

    def lex_all(self, tokens):
        out = {k: [] for k in self.lex}
        for g in ngrams(tokens):
            for name in self.index.get(g, ()):
                out[name].append(g)
        return out

    def scan(self, tokens):
        """One pass over the message: every lexicon hit and every topic hit."""
        lex = {k: [] for k in self.lex}
        topics = {}
        n = len(tokens)
        for i in range(n):
            g1 = tokens[i]
            hit = self.index.get(g1)
            if hit:
                for name in hit:
                    lex[name].append(g1)
            t1 = self.topic_index.get(g1)
            if t1:
                for tp in t1:
                    topics.setdefault(tp, []).append(g1)
            if i + 1 < n:
                g2 = g1 + " " + tokens[i + 1]
                hit = self.index.get(g2)
                if hit:
                    for name in hit:
                        lex[name].append(g2)
                t2 = self.topic_index.get(g2)
                if t2:
                    for tp in t2:
                        topics.setdefault(tp, []).append(g2)
                if i + 2 < n:
                    g3 = g2 + " " + tokens[i + 2]
                    hit = self.index.get(g3)
                    if hit:
                        for name in hit:
                            lex[name].append(g3)
                    t3 = self.topic_index.get(g3)
                    if t3:
                        for tp in t3:
                            topics.setdefault(tp, []).append(g3)
        return lex, topics

    def topic_hits(self, tokens):
        out = {}
        for g in ngrams(tokens):
            for topic in self.topic_index.get(g, ()):
                out.setdefault(topic, []).append(g)
        return out

    # -- one message
    def _base(self, m, prev, gap, streak, repeat_prev, prev_len):
        t = m.text
        raw, toks, emo = tokenize(t)
        lex, topics = self.scan(toks)
        arabic = sum(1 for c in t if "\u0600" <= c <= "\u06ff")
        letters = sum(1 for c in t if c.isalpha())
        nt = len(raw)
        dtu = datetime.fromtimestamp(m.ts, timezone.utc)
        ang = 2 * math.pi * dtu.hour / 24.0
        stretched = any(len(x) >= 3 and len(set(x)) == 1 for x in raw)
        vec = [
            math.log1p(len(t)), math.log1p(nt),
            1.0 if ("؟" in t or "?" in t) else 0.0,
            1.0 if "!" in t else 0.0,
            1.0 if ("..." in t or "…" in t) else 0.0,
            1.0 if laughter(t) else 0.0,
            min(len(emo), 5) / 5.0,
            1.0 if NEGATORS & set(toks) else 0.0,
            1.0 if any(franco(x) for x in raw) else 0.0,
            1.0 if stretched else 0.0,
            (arabic / letters) if letters else 0.0,
            1.0 if lex["greeting"] else 0.0,
            1.0 if lex["goodbye"] else 0.0,
            1.0 if lex["question_words"] else 0.0,
            1.0 if lex["affection"] else 0.0,
            1.0 if lex["repair"] else 0.0,
            1.0 if lex["gratitude"] else 0.0,
            1.0 if lex["refusal"] else 0.0,
            1.0 if lex["vocative"] else 0.0,
            1.0 if nt <= 3 else 0.0,
            1.0 if repeat_prev else 0.0,
            math.sin(ang), math.cos(ang),
            1.0 if dtu.weekday() >= 4 else 0.0,
            math.log1p(min(gap, MAX_GAP)),
            min(streak, 5) / 5.0,
            math.log1p(prev_len),
        ]
        meta = {"tokens": toks, "raw": raw, "emoji": emo, "lex": lex, "nt": nt, "topics": topics,
                "conflict": bool(lex["conflict"]), "affection": bool(lex["affection"]),
                "question": 1.0 if ("؟" in t or "?" in t) else 0.0,
                "gap": gap, "side": m.side, "repeat": repeat_prev}
        return vec, meta

    def extract(self, messages):
        recs, hist = [], []
        n = 0
        side_counts, init_counts = {}, {}
        gap_sum, gap_n = 0.0, 0
        conf_n = aff_n = q_n = 0
        first_ts = None
        prev, streak = None, 0
        for m in messages:
            gap = MAX_GAP if prev is None else max(0.0, m.ts - prev.ts)
            if gap >= EXCHANGE_GAP:
                init_counts[m.side] = init_counts.get(m.side, 0) + 1
            streak = streak + 1 if (prev is not None and prev.side == m.side) else 1
            rep = bool(prev is not None and clean(m.text).strip() == clean(prev.text).strip())
            base, meta = self._base(m, prev, gap, streak, rep, 0 if prev is None else len(prev.text))
            w = hist[-WINDOW_SIZE:]
            wp = w + [meta]
            wn = len(wp)
            window = [
                math.log1p(sum(x["nt"] for x in wp) / wn),
                sum(x["question"] for x in wp) / wn,
                sum(1.0 for x in wp if x["conflict"]) / wn,
                sum(1.0 for x in wp if x["affection"]) / wn,
                math.log1p(sum(x["gap"] for x in wp) / wn),
                sum(1.0 for x in wp if x["side"] == m.side) / wn,
                sum(1.0 for x in wp if x["repeat"]) / wn,
                sum(1.0 for x in wp if x["nt"] <= 3) / wn,
            ]
            n += 1
            side_counts[m.side] = side_counts.get(m.side, 0) + 1
            if first_ts is None:
                first_ts = m.ts
            if prev is not None:
                gap_sum += math.log1p(gap); gap_n += 1
            conf_n += 1 if meta["conflict"] else 0
            aff_n += 1 if meta["affection"] else 0
            q_n += 1 if meta["question"] else 0
            span = max((m.ts - first_ts) / 86400.0, 1 / 24)
            tot_init = max(sum(init_counts.values()), 1)
            convo = [
                math.log1p(span), math.log1p(n / span),
                (gap_sum / gap_n) if gap_n else math.log1p(MAX_GAP),
                (init_counts.get(m.side, 0) + 0.5) / (tot_init + 1.0),
                conf_n / n, aff_n / n, q_n / n, side_counts[m.side] / n,
            ]
            recs.append({"m": m, "base": base, "window": window, "convo": convo, "meta": meta,
                         "gap_before": gap, "tokens": meta["tokens"], "emoji": meta["emoji"],
                         "lex": meta["lex"], "topics": meta["topics"]})
            hist.append(meta)
            prev = m
        return recs

    def vector(self, rec, mode):
        if mode == "message":
            ctx = [0.0] * (len(self.fam["window"]) + len(self.fam["convo"]))
        elif mode == "window":
            ctx = list(rec["window"]) + [0.0] * len(self.fam["convo"])
        else:
            ctx = list(rec["window"]) + list(rec["convo"])
        return rec["base"] + ctx

    # -- scoring
    @staticmethod
    def _logreg(model, x):
        z = model["bias"]
        for i, v in enumerate(x):
            z += model["weights"][i] * (v - model["mean"][i]) / (model["std"][i] or 1.0)
        return 1.0 / (1.0 + math.exp(-max(-60.0, min(60.0, z))))

    def _score(self, key, x):
        from operator import mul
        w, c = self._fast[key]
        z = sum(map(mul, w, x)) + c
        return 1.0 / (1.0 + math.exp(-max(-60.0, min(60.0, z))))

    def polarity(self, toks):
        """Lexicon polarity, phrase-aware, with a one-token negation flip."""
        score, hits, i = 0.0, [], 0
        n = len(toks)
        while i < n:
            two = toks[i] + " " + toks[i + 1] if i + 1 < n else None
            if two and (two in self.pol["pos"] or two in self.pol["neg"]):
                w = 1.0 if two in self.pol["pos"] else -1.0
                if i > 0 and toks[i - 1] in NEGATORS:
                    w = -w
                score += w
                hits.append({"word": two, "weight": w})
                i += 2
                continue
            t = toks[i]
            w = 1.0 if t in self.pol["pos"] else (-1.0 if t in self.pol["neg"] else 0.0)
            if w:
                if i > 0 and toks[i - 1] in NEGATORS:
                    w = -w
                score += w
                hits.append({"word": t, "weight": w})
            i += 1
        return score, hits

    def nb_multi(self, model, toks, top_k=5):
        """Multinomial NB over labels another model produced (tone, topic, flags)."""
        classes = model["classes"]
        scores = list(model["prior"])
        table = model["tokens"]
        seen = set()
        for t in toks:
            if t in table and t not in seen:
                seen.add(t)
                row = table[t]
                for i in range(len(classes)):
                    scores[i] += row[i]
        mx = max(scores)
        exps = [math.exp(s - mx) for s in scores]
        z = sum(exps) or 1.0
        probs = [e / z for e in exps]
        best = max(range(len(classes)), key=lambda i: probs[i])
        contrib = sorted(((t, table[t][best] - max(table[t])) for t in seen), key=lambda kv: kv[1])[:top_k]
        return (classes[best], probs[best], {c: rnd(pr, 4) for c, pr in zip(classes, probs)},
                [{"word": w, "contribution": rnd(c, 3)} for w, c in contrib])

    def classify(self, text):
        """What the engine decides about one sentence, with the words that decided it."""
        raw, toks, emo = tokenize(text)
        lex, topics = self.scan(toks)
        score, hits = self.polarity(toks)
        tone = self.m["tone"]
        prior = tone["prior_log_odds"]
        s = prior
        seen, thits = set(), []
        for t in toks:
            if t in tone["tokens"] and t not in seen:
                seen.add(t)
                s += tone["tokens"][t]
                thits.append({"word": t, "log_odds": tone["tokens"][t]})
        thits.sort(key=lambda kv: -abs(kv["log_odds"]))
        p_pos = 1.0 / (1.0 + math.exp(-max(-60.0, min(60.0, s))))
        # The label comes from the lexicon only. The learned tone model is reported next to
        # it but never overrides it: on the hand-labelled dev set it scored at chance.
        label = "positive" if score > 0 else ("negative" if score < 0 else "neutral")
        flags = [k for k in ("conflict", "repair", "affection", "greeting", "goodbye",
                             "gratitude", "refusal", "question_words") if lex[k]]
        return {
            "label": label,
            "polarity_score": score,
            "polarity_words": hits,
            "lexicon_flags": flags,
            "flag_words": {k: lex[k][:6] for k in flags},
            "learned_tone": {"p_positive": rnd(p_pos, 4), "log_odds": rnd(s, 3),
                             "top_words": thits[:6],
                             "note": "trained on emoji distant labels; weak on its own"},
            "topics": topics,
            "emoji": emo,
            "tokens": len(raw),
            "model_labels": self.model_labels(toks),
        }

    def model_labels(self, toks):
        """Labels learned from another model's JSONL, if this artifact carries them."""
        sup = self.m.get("supervised") or {}
        models = sup.get("models") or {}
        out = {}
        if models.get("tone"):
            lab, p, probs, contrib = self.nb_multi(models["tone"], toks)
            out["tone"] = {"label": lab, "p": rnd(p, 4), "probs": probs, "top_words": contrib,
                           "confident": p >= 0.45,
                           "note": "below 0.45 the reading is a best guess, not a claim"}
        if models.get("tone_subword"):
            lab, p, probs, contrib = self.nb_multi(models["tone_subword"], subword_tokens(toks))
            out["tone_subword"] = {"label": lab, "p": rnd(p, 4), "probs": probs, "top_words": contrib,
                                   "confident": p >= 0.45,
                                   "note": "same training rows read as character n-grams, so an unseen word "
                                           "form still contributes the parts it is built from"}
        if models.get("topic"):
            lab, p, probs, contrib = self.nb_multi(models["topic"], toks)
            out["topic"] = {"label": lab, "p": rnd(p, 4), "probs": probs, "top_words": contrib}
        if models.get("probe_tone"):
            lab, pr, probs, contrib = self.nb_multi(models["probe_tone"], toks)
            out["probe_tone"] = {"label": lab, "p": rnd(pr, 4), "probs": probs, "top_words": contrib,
                                 "note": "learned from generated probe sentences, for words his chats never use"}
        if models.get("tone_generated"):
            lab, pr, probs, contrib = self.nb_multi(models["tone_generated"], toks)
            out["generated_tone"] = {"label": lab, "p": rnd(pr, 4), "probs": probs, "top_words": contrib,
                                     "note": "trained on generated sentences, not on his chats: it reads its own "
                                             "register well and real chat worse (corpus macro-F1 -0.107 when blended), "
                                             "so use it only for fine categories the corpus layers cannot score"}
        if models.get("probe_tone_fine"):
            lab, pr, probs, contrib = self.nb_multi(models["probe_tone_fine"], toks)
            out["probe_tone_fine"] = {"label": lab, "p": rnd(pr, 4), "probs": probs, "top_words": contrib,
                                      "note": "same layer, the labeller's eight fine tones; score fine-grained "
                                              "categories here, not on the three-way polarity"}
        if models.get("question"):
            lab, p, probs, contrib = self.nb_multi(models["question"], toks)
            q = probs.get("y", 0.0)
            out["question"] = {"p": rnd(q, 4), "is_question": q >= 0.35, "threshold": 0.35,
                               "top_words": contrib,
                               "note": "learned question detector, not a word list: threshold 0.35 measured on the "
                                       "labelled rows at precision 0.91 and recall 0.70"}
        flags = {}
        for flag in ("complaint", "question", "purchase_signal", "problem"):
            if models.get(flag):
                _, _, probs, _ = self.nb_multi(models[flag], toks)
                flags[flag] = rnd(probs.get("y", 0.0), 4)
        if flags:
            out["flags"] = flags
        return out or None

    def predict(self, recs, mode="window"):
        out = {"instant_reply": [], "slow_reply": []}
        for r in recs:
            x = self.vector(r, mode)
            for task in out:
                out[task].append(self._score((task, mode), x))
        return out

    def conversation_forecast(self, recs):
        """Trailing-30-day aggregates -> probability of any message in the next 7 days."""
        if len(recs) < 10:
            return None
        model = self.m["conversation_model"]
        cut = recs[-1]["m"].ts
        win = [r for r in recs if r["m"].ts >= cut - 30 * 86400]
        if len(win) < 10:
            win = recs[-10:]
        span = max((cut - win[0]["m"].ts) / 86400.0, 1.0)
        sides, gaps = {}, []
        conflict = aff = quest = 0
        for r in win:
            sides[r["m"].side] = sides.get(r["m"].side, 0) + 1
            conflict += 1 if r["lex"]["conflict"] else 0
            aff += 1 if r["lex"]["affection"] else 0
            quest += 1 if ("؟" in r["m"].text or "?" in r["m"].text) else 0
        lags = [recs[i + 1]["m"].ts - recs[i]["m"].ts for i in range(max(0, len(recs) - 200), len(recs) - 1)]
        med = sorted(lags)[len(lags) // 2] if lags else 3600.0
        active_days = len({int(r["m"].ts // 86400) for r in win})
        last7 = sum(1 for r in win if r["m"].ts >= cut - 7 * 86400)
        prev7 = sum(1 for r in win if cut - 14 * 86400 <= r["m"].ts < cut - 7 * 86400)
        x = [math.log1p(len(win) / span), math.log1p(active_days), math.log1p(med),
             max(sides.values()) / len(win), conflict / len(win), aff / len(win),
             quest / len(win), math.log1p(len(win)), (last7 + 1) / (prev7 + 1),
             math.log1p((cut - win[-1]["m"].ts) / 3600.0), math.log1p(span), len(sides) / 2.0]
        return {"p_active_next_7d": rnd(self._score(("conversation_model", "chat"), x), 4),
                "messages_last_30d": len(win), "active_days_last_30d": active_days}

    # -- the report
    def analyze(self, messages, mode="conversation"):
        recs = self.extract(messages)
        if not recs:
            return {"error": "no messages"}
        sides = {}
        for r in recs:
            sides[r["m"].side] = sides.get(r["m"].side, 0) + 1
        top = sorted(sides, key=lambda s: -sides[s])[:2]
        names = {top[0]: "طرف أ"}
        if len(top) > 1:
            names[top[1]] = "طرف ب"
        for s in sides:
            names.setdefault(s, "طرف آخر")

        def per_side():
            return {names[s]: {"messages": sides[s], "share": rnd(sides[s] / len(recs), 4)} for s in top}

        # initiation
        opens = {s: 0 for s in top}
        for i, r in enumerate(recs):
            if r["gap_before"] >= EXCHANGE_GAP:
                if r["m"].side in opens:
                    opens[r["m"].side] += 1
        tot_opens = sum(opens.values()) or 1
        initiation = {"by_side": {names[s]: {"opens": opens[s], "share": rnd(opens[s] / tot_opens, 4)} for s in top},
                      "exchanges": tot_opens}

        # response latency
        lat = {s: [] for s in top}
        for i, r in enumerate(recs):
            for j in range(i + 1, len(recs)):
                if recs[j]["m"].side != r["m"].side:
                    if r["m"].side in lat:
                        lat[r["m"].side].append(recs[j]["m"].ts - r["m"].ts)
                    break

        def pct(v, p):
            if not v:
                return None
            s = sorted(v)
            return s[min(len(s) - 1, int(len(s) * p))]

        response = {"by_side": {}, "fast_seconds": 30, "slow_seconds": 900}
        for s in top:
            v = lat[s]
            response["by_side"][names[s]] = {
                "replies": len(v),
                "median_s": int(pct(v, 0.5)) if v else None,
                "p90_s": int(pct(v, 0.9)) if v else None,
                "instant_share": rnd(sum(1 for x in v if x <= 30) / len(v), 4) if v else None,
                "slow_share": rnd(sum(1 for x in v if x > 900) / len(v), 4) if v else None,
            }

        # reciprocity
        msg_ratio = (sides[top[0]] / sides[top[1]]) if len(top) > 1 else 1.0
        init_ratio = (opens[top[0]] / opens[top[1]]) if len(top) > 1 and opens[top[1]] else 1.0
        m0 = response["by_side"][names[top[0]]]["median_s"]
        m1 = response["by_side"][names[top[1]]]["median_s"] if len(top) > 1 else None
        lat_ratio = (m1 / m0) if (m0 and m1) else 1.0
        balance = 1.0 / (1.0 + abs(math.log(max(msg_ratio, 1e-6))) + abs(math.log(max(init_ratio, 1e-6))) * 0.5
                         + abs(math.log(max(lat_ratio, 1e-6))) * 0.5)
        reciprocity = {"message_ratio": rnd(msg_ratio, 3), "initiation_ratio": rnd(init_ratio, 3),
                       "latency_ratio": rnd(lat_ratio, 3), "balance": rnd(balance, 3)}

        # emotion
        emo = {}
        for s in top:
            mine = [r for r in recs if r["m"].side == s]
            pos = neg = aff = em = 0
            for r in mine:
                sc, _ = self.polarity(r["tokens"])
                pos += 1 if sc > 0 else 0
                neg += 1 if sc < 0 else 0
                aff += 1 if r["lex"]["affection"] else 0
                em += len(r["emoji"])
            emo[names[s]] = {"positive_share": rnd(pos / len(mine), 3),
                             "negative_share": rnd(neg / len(mine), 3),
                             "affection_rate": rnd(aff / len(mine), 3),
                             "emoji_per_message": rnd(em / len(mine), 3)}

        # conflict episodes
        conflict_idx = [i for i, r in enumerate(recs) if r["lex"]["conflict"]]
        episodes, cur = [], []
        for i in conflict_idx:
            if cur and recs[i]["m"].ts - recs[cur[-1]]["m"].ts > 6 * 3600:
                episodes.append(cur); cur = []
            cur.append(i)
        if cur:
            episodes.append(cur)
        conflict = {"marker_messages": len(conflict_idx),
                    "share": rnd(len(conflict_idx) / len(recs), 4),
                    "episodes": len(episodes),
                    "longest_episode_messages": max((len(e) for e in episodes), default=0)}

        # repair
        repair_idx = [i for i, r in enumerate(recs) if r["lex"]["repair"]]
        repaired = 0
        for e in episodes:
            after = e[-1]
            # a repair counts when it lands within 10 messages of the episode's last marker
            if any(after < i <= after + 10 for i in repair_idx):
                repaired += 1
        repair = {"marker_messages": len(repair_idx),
                  "episodes": len(episodes),
                  "episodes_with_repair": repaired,
                  "repair_rate": rnd(repaired / len(episodes), 3) if episodes else None}

        # engagement over time
        weeks = {}
        for r in recs:
            k = datetime.fromtimestamp(r["m"].ts, timezone.utc).strftime("%Y-W%V")
            weeks[k] = weeks.get(k, 0) + 1
        wk = sorted(weeks.items())
        slope = None
        if len(wk) >= 4:
            ys = [v for _, v in wk]
            xs = list(range(len(ys)))
            mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
            den = sum((x - mx) ** 2 for x in xs) or 1
            slope = rnd(sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / den, 3)
        engagement = {"messages": len(recs), "weeks": len(wk),
                      "per_week": rnd(len(recs) / max(len(wk), 1), 1),
                      "weekly_series": [[k, v] for k, v in wk][-12:],
                      "trend_per_week": slope}

        # consistency
        months = {}
        for i, r in enumerate(recs):
            k = datetime.fromtimestamp(r["m"].ts, timezone.utc).strftime("%Y-%m")
            months.setdefault(k, []).append(r)
        month_stats = {}
        for k, rs in months.items():
            month_stats[k] = len(rs)
        counts = list(month_stats.values())
        mean_c = sum(counts) / len(counts)
        sd_c = math.sqrt(sum((c - mean_c) ** 2 for c in counts) / len(counts))
        consistency = {"months": len(counts), "monthly_messages_mean": rnd(mean_c, 1),
                       "monthly_messages_cv": rnd(sd_c / mean_c, 3) if mean_c else None,
                       "stability": rnd(1 / (1 + (sd_c / mean_c if mean_c else 0)), 3)}

        # behavioural change points (monthly z-scores)
        changes = []
        if len(counts) >= 4:
            for k, c in month_stats.items():
                z = (c - mean_c) / (sd_c or 1)
                if abs(z) >= 1.5:
                    changes.append({"month": k, "z": rnd(z, 2), "messages": c})
            changes.sort(key=lambda x: -abs(x["z"]))
        behavioral = {"change_points": changes[:5]}

        # context (topics)
        topic_counts = {}
        for r in recs:
            for t in r["topics"]:
                topic_counts[t] = topic_counts.get(t, 0) + 1
        topics = sorted(topic_counts.items(), key=lambda kv: -kv[1])[:6]
        context = {"topics": [{"topic": t, "messages": n, "share": rnd(n / len(recs), 3)} for t, n in topics]}

        # personality style per side
        personality = {}
        for s in top:
            mine = [r for r in recs if r["m"].side == s]
            n = len(mine) or 1
            personality[names[s]] = {
                "avg_words": rnd(sum(len(r["meta"]["raw"]) for r in mine) / n, 2),
                "question_rate": rnd(sum(1 for r in mine if "؟" in r["m"].text or "?" in r["m"].text) / n, 3),
                "emoji_rate": rnd(sum(len(r["emoji"]) for r in mine) / n, 3),
                "affection_rate": rnd(sum(1 for r in mine if r["lex"]["affection"]) / n, 3),
                "conflict_rate": rnd(sum(1 for r in mine if r["lex"]["conflict"]) / n, 3),
                "opens_share": rnd(opens.get(s, 0) / (tot_opens or 1), 3),
            }

        # relationship dynamics summary
        drivers = {
            "message_balance": rnd(msg_ratio, 3),
            "initiation_balance": rnd(init_ratio, 3),
            "latency_balance": rnd(lat_ratio, 3),
            "conflict_share": conflict["share"],
            "affection_rate": rnd(sum(v["affection_rate"] for v in emo.values()) / max(len(emo), 1), 3),
            "trend_per_week": slope,
        }
        state = "متوازنة"
        if balance < 0.55:
            state = "غير متوازنة"
        if conflict["share"] > 0.05 and (repair["repair_rate"] or 0) < 0.5:
            state = "متوترة"
        elif conflict["share"] > 0.05:
            state = "فيها خلافات بتتصالح"
        if (slope or 0) < -1 and len(wk) >= 6:
            state = "بتبعد"
        elif (slope or 0) > 1 and len(wk) >= 6:
            state = "بتزيد"
        dynamics = {"state": state, "balance": rnd(balance, 3), "drivers": drivers}

        preds = self.predict(recs, mode)
        predictions = {
            "mode": mode,
            "instant_reply_mean": rnd(sum(preds["instant_reply"]) / len(recs), 3),
            "slow_reply_mean": rnd(sum(preds["slow_reply"]) / len(recs), 3),
            "forecast": self.conversation_forecast(recs),
        }

        return {
            "engine_version": self.m["engine_version"],
            "model_format": self.m["format"],
            "mode": mode,
            "chat": {"messages": len(recs), "sides": per_side(),
                     "first": recs[0]["m"].dt, "last": recs[-1]["m"].dt,
                     "span_days": rnd((recs[-1]["m"].ts - recs[0]["m"].ts) / 86400, 1)},
            "initiation": initiation, "response": response, "reciprocity": reciprocity,
            "emotion": emo, "conflict": conflict, "repair": repair,
            "engagement": engagement, "consistency": consistency,
            "behavioral_changes": behavioral, "context": context,
            "personality": personality, "dynamics": dynamics,
            "predictions": predictions,
        }

    def analyze_text(self, text, mode="conversation"):
        msgs, stats = parse_export(text)
        rep = self.analyze(msgs, mode=mode)
        rep["parse"] = stats
        return rep


def main(argv):
    if len(argv) < 3:
        print(__doc__)
        return 2
    model_path, chat_path = argv[1], argv[2]
    mode = "conversation"
    as_json = "--json" in argv
    if "--mode" in argv:
        mode = argv[argv.index("--mode") + 1]
    eng = Engine.from_file(model_path)
    text = open(chat_path, encoding="utf-8", errors="replace").read()
    if chat_path.endswith(".txt") is False:
        print(eng.classify(text))
        return 0
    rep = eng.analyze_text(text, mode=mode)
    print(json.dumps(rep, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
