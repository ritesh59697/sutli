"""Narrate each scene in scenes.json (or the file named by SCENES) and write <OUT_DIR>/audio/<scene>.wav plus durations.json,
which record.mjs uses to hold each scene for its narration, and captions.json: each scene's narration
split into short phrases timed to the words (seconds from the start of the trimmed clip), which
record.mjs burns in. Phrase length: voice.json "captions".

Engine and settings: voice.json ("engine": "kokoro" | "elevenlabs").
- kokoro: Kokoro-82M run locally (needs the .venv from render.sh). "pronunciations" maps words to
  phonemes for the spoken text only.
- elevenlabs: API key only from ELEVENLABS_API_KEY or the file named by ELEVENLABS_ENV_FILE, never
  printed; neighbouring lines are sent as previous_text/next_text context. It gives no word times,
  so captions need kokoro.
Every clip is cached by its exact request, silence-trimmed at both ends and resampled.
"""
import hashlib, json, os, re, subprocess, sys, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get("OUT_DIR") or sys.exit("Set OUT_DIR (render.sh does this)")
scenes = json.load(open(os.path.join(HERE, os.environ.get("SCENES", "scenes.json"))))["scenes"]  # SCENES picks another video's script
cfg = json.load(open(os.path.join(HERE, "voice.json")))
ENGINE = cfg["engine"]
AUDIO = os.path.join(OUT, "audio")
CACHE = os.path.join(OUT, "voice-cache", ENGINE)
os.makedirs(CACHE, exist_ok=True)
os.makedirs(AUDIO, exist_ok=True)
SR = str(cfg["sampleRate"])


def run(*a): subprocess.run(a, check=True)
def dur(p): return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p]).decode())
def digest(obj): return hashlib.sha256(json.dumps(obj, sort_keys=True).encode()).hexdigest()[:20]


def elevenlabs_key():
    k = os.environ.get("ELEVENLABS_API_KEY")
    f = os.environ.get("ELEVENLABS_ENV_FILE")
    if not k and f and os.path.exists(f):
        for line in open(f):
            if line.strip().startswith("ELEVENLABS_API_KEY="):
                k = line.split("=", 1)[1].strip().strip("'\"")
    if not k:
        sys.exit("No ElevenLabs key: set ELEVENLABS_API_KEY or ELEVENLABS_ENV_FILE")
    return k


def elevenlabs(text, prev_text, next_text):
    sys.exit("Captions need word times, which only the kokoro engine gives here")
    v = cfg["elevenlabs"]
    body = {"text": text, "model_id": v["modelId"], "voice_settings": v["voiceSettings"]}
    if prev_text: body["previous_text"] = prev_text
    if next_text: body["next_text"] = next_text
    raw = os.path.join(CACHE, digest([v["voiceId"], v["outputFormat"], body]) + ".mp3")
    if not os.path.exists(raw) or os.path.getsize(raw) == 0:
        url = f"{v['apiBase'].rstrip('/')}/v1/text-to-speech/{v['voiceId']}?output_format={v['outputFormat']}"
        req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                     headers={"xi-api-key": elevenlabs_key(), "Content-Type": "application/json", "Accept": "audio/mpeg"})
        try:
            with urllib.request.urlopen(req, timeout=120) as r: audio = r.read()
        except urllib.error.HTTPError as e:
            sys.exit(f"ElevenLabs {e.code}: {e.read().decode(errors='replace')[:400]}")
        open(raw + ".part", "wb").write(audio); os.replace(raw + ".part", raw)
        print(f"  voiced: {text[:60]}")
    return raw


_pipeline = None
def kokoro(text, _prev, _next):
    """Returns the raw clip and its words as [text, start, end] in seconds of the raw clip."""
    global _pipeline
    k = cfg["kokoro"]
    spoken = text
    for word in sorted(k.get("pronunciations", {}), key=len, reverse=True):  # longest first: HackCanton before Canton
        spoken = re.sub(rf"(?<![\w\[]){re.escape(word)}(?![\w\]])", f"[{word}](/{k['pronunciations'][word]}/)", spoken)
    raw = os.path.join(CACHE, digest([k["repoId"], k["voice"], k["langCode"], k["speed"], spoken]) + ".wav")
    words_file = raw[:-4] + ".words.json"
    if not os.path.exists(raw) or not os.path.exists(words_file):
        import numpy as np, soundfile as sf
        from kokoro import KPipeline
        _pipeline = _pipeline or KPipeline(lang_code=k["langCode"], repo_id=k["repoId"])
        chunks, words, offset = [], [], 0.0
        for r in _pipeline(spoken, voice=k["voice"], speed=k["speed"]):
            audio = r.audio.numpy()
            for t in r.tokens or []:
                st = None if t.start_ts is None else offset + t.start_ts
                en = None if t.end_ts is None else offset + t.end_ts
                words.append([t.text, t.whitespace, st, en])
            chunks.append(audio)
            offset += len(audio) / k["nativeRate"]
        sf.write(raw + ".part.wav", np.concatenate(chunks), k["nativeRate"]); os.replace(raw + ".part.wav", raw)
        json.dump(words, open(words_file, "w"))
        print(f"  voiced: {text[:60]}")
    return raw, json.load(open(words_file))


def cues(words, lead, c):
    """Groups words into caption phrases: break after sentence ends, after a comma once a phrase has
    minWords, and always at maxWords. Times are shifted by the trimmed lead-in."""
    merged = []  # punctuation joins the word before it
    for text, ws, st, en in words:
        if merged and not re.search(r"\w", text):
            merged[-1][0] += text + ws
            if en is not None: merged[-1][3] = en
            continue
        merged.append([text + ws, None, st, en])
    for i, w in enumerate(merged):  # a word with no time takes its neighbours'
        if w[2] is None: w[2] = merged[i - 1][3] if i else 0.0
        if w[3] is None: w[3] = w[2]
    out, cur = [], []
    for i, w in enumerate(merged):
        cur.append(w)
        t = w[0].strip()
        brk = next((j for j in range(i + 1, len(merged)) if re.search(r"[.!?;:,]$", merged[j][0].strip())), len(merged) - 1)
        short_tail = brk - i < c["minWords"] // 2 + 1  # don't strand one or two words before a pause
        if ((len(cur) >= c["maxWords"] and not short_tail) or i == len(merged) - 1 or re.search(r"[.!?;:]$", t)
                or (re.search(r",$", t) and len(cur) >= c["minWords"])):
            out.append({"text": "".join(x[0] for x in cur).strip(),
                        "start": round(max(0.0, cur[0][2] - lead), 3), "end": round(max(0.0, cur[-1][3] - lead), 3),
                        "words": [[x[0].strip(), round(max(0.0, x[2] - lead), 3), round(max(0.0, x[3] - lead), 3)] for x in cur]})
            cur = []
    return out


tts = {"kokoro": kokoro, "elevenlabs": elevenlabs}[ENGINE]
durations, captions = {}, {}
trim = f"silenceremove=start_periods=1:start_threshold={cfg['trimThresholdDb']}dB:start_silence=0.02"
for i, s in enumerate(scenes):
    prev_text = scenes[i - 1]["voice"] if i else None
    next_text = scenes[i + 1]["voice"] if i + 1 < len(scenes) else None
    raw, words = tts(s["voice"], prev_text, next_text)
    wav = os.path.join(AUDIO, f"{s['id']}.wav")
    head = os.path.join(AUDIO, f"{s['id']}.head.wav")  # start trim only: how much lead-in was cut
    run("ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-af", trim, head)
    lead = dur(raw) - dur(head)
    os.remove(head)
    run("ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-af", f"{trim},areverse,{trim},areverse", "-ar", SR, "-ac", "2", wav)
    durations[s["id"]] = dur(wav)
    captions[s["id"]] = cues(words, lead, cfg["captions"])
    print(f"{s['id']:10s} {durations[s['id']]:6.2f}s  {len(captions[s['id']])} captions")
json.dump(durations, open(os.path.join(AUDIO, "durations.json"), "w"), indent=2)
json.dump(captions, open(os.path.join(AUDIO, "captions.json"), "w"), indent=2, ensure_ascii=False)
print("total voice", round(sum(durations.values()), 1), "s")
