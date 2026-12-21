"""Veena: the most natural Indian voices here (free, Apache 2.0, maya-research/Veena), for English and Hindi.

A small language model in Ollama (veena:q8, made from the official files) writes sound codes, and SNAC turns them into sound.
The sound is sent out while it is still being made, so the first words come in well under a second.
"""
import json
import re
import threading
import urllib.request

import numpy as np

MODEL = "veena:q8"
SPEAKERS = {"kavya": (21, 0.2), "maitri": (21, 0.4), "vinaya": (21, 0.4)}  # seed and temperature that spoke most clearly in tests
# Without this the model sometimes changes to a man's voice, mostly in short questions. Each voice first gets one sentence she already said
# (the sound codes below, in groups of 7), and then goes on in that same voice.
SAID = {v: "Hello, this is a call from Peers Global. How can I help you today?" for v in ("maitri", "vinaya")}
# Kavya (Genie's voice): a sample that ends calmly, chosen from eight by checking every word with speech recognition (53 of 54 right).
# The older sample ended in a question, which put an extra sound before sentences that start with "I" ("Mine" for "I am").
SAID["kavya"] = "I understand. It is free to download, and I will wait right here."
CODES = {
    "kavya": "4094 1983 1882 20 1784 1858 888 459 2877 2278 94 3657 3979 206 3863 1151 4019 2528 772 1352 1645 1848 2789 3144 1384 3847 2087 3571 980 1137 2170 2043 3500 292 1622 3760 3318 627 927 2242 3319 3063 3285 598 181 2025 2240 731 1913 1434 1391 3466 962 639 3285 3585 1477 3461 3527 2586 3604 62 2059 2114 1458 1567 3904 2110 3830 1391 1936 3418 1667 161 690 2486 2370 960 1601 2486 2486 3804 161 1514 3487 2715 1755 2389 1234 2248 2841 1501 2979 1789 1020 2109 586 3437 3001 3774 2490 3918 2233 2748 2266 1373 2594 3091 283 2189 570 1008 3166 2568 493 3656 214 800 2062 1725 1172 4051 322 2531 2457 916 2783 1223 1805 2286 2466 14 2543 1058 1258 375 634 1318 2824 3771 2102 757 4052 4052 3256 1724 119 2632 127 223 3799 3523 2661 2451 2006 2167 458 2407 2518 567 1621 3531 1874 2138 1640 2705 3817 1003 568 3866 1544 617 3299 2462 614 2335 4048 3023 172 2788 3896 783 134 1318 906 2181 1874 3096 4045 945 1935 2795 1215 3729 3141 3364 1656 2813 3274 2901 1290 1460 3302 1483 2425 793 2537 691 3364 3941 3001 544 1798 1658 3382 3556 1020 76 46 927 2468 1739 2871 1768 557 1713 3037 3863 525 441 1218 3284 1874 1665 2437 1607 2286 1484 2437 4028 2509 3668 1300 2172 2593 2830 1533 299 230 2232 2058 1540 1344 1938 146 3518 2872 3050 2581 574 2872 3703 2081 417 635 858 717 861 1857 1755 2110 3431 883 2114 4081 2486 1135 4081 2370 2122 2068 1404 328 2041 1736 2904 1855",
    "maitri": "717 1736 1179 3651 1685 1755 1135 1541 2531 3588 1856 17 4017 3051 3506 399 1659 3311 109 414 2091 2235 2305 3326 2684 1283 2420 1748 1565 1473 1118 3885 3165 2224 3753 2138 3877 3317 3128 603 1085 3768 1834 1245 2705 1252 576 3763 1043 717 2110 1775 2103 1685 3830 3830 2644 4081 429 429 2531 2202 2172 717 3418 1755 883 1685 161 1391 98 1685 912 1486 1468 4003 3760 1636 1049 3920 440 390 185 135 2564 2247 920 3147 964 2619 1910 2335 1980 3398 195 2969 2016 2281 2681 2089 613 2652 1719 2348 3388 2601 2072 2436 256 2791 1365 3613 1680 2126 3097 1368 1410 2863 2562 2687 3421 438 4036 3087 2355 1583 1542 4017 1438 828 2025 774 2639 3888 706 3354 2617 3180 1911 1465 1056 2213 3184 1730 3803 3366 2256 1058 1455 3238 1170 3168 1170 3797 590 3259 2139 2139 1366 1989 3921 3609 1473 3533 3456 2638 1631 986 1486 2612 1845 872 448 346 848 47 2052 3980 2700 200 3806 654 619 1355 418 3175 163 562 1917 2394 3879 1541 78 1189 3191 2482 82 748 920 1296 241 1577 1315 1170 3448 3386 2436 2531 3830 3830 717 3804 1855 912 1685 161 161 3410 519 1091 3781 11 1563 857 1682 848 2439 2228 3058 78 3819 3095 510 1974 2332 3783 1171 330 3205 895 2951 175 996 3900 4034 1348 715 2901 206 2781 1111 1624 1537 2211 3216 2558 3824 1771 3527 2370 3306 796 149 3418 2839 3630 1899 984 72 3252 2048 1114 2696 1614 3489 2841 3768 1852 452 1539 294 3903 3885 1962 3884 3006 3520 1629 1096 1882 853 823 2868 3957 3422 1651 3671 3399 3836 572 3689 2984 3836 95 2858 2065 1696 1477 717 2531 1755 1278 1685 161 1391 2068 2918 1811 2178 1736 3602 1855",
    "vinaya": "1313 1018 1954 3370 2918 2593 1858 3205 427 3464 3781 1975 1130 1967 3633 3559 3659 2572 338 3387 1751 2291 3986 1115 244 3528 1646 3460 1375 3877 1878 3916 3877 804 3167 1147 3736 3537 2615 1633 605 2705 359 3922 3063 961 576 3911 3294 717 3418 1391 1755 1685 1755 1755 98 1314 1755 1135 1679 203 3953 1636 1049 2819 1934 390 2205 2412 1760 4040 920 1288 1211 1844 1096 2838 3098 1190 3023 3617 2755 1115 2681 527 3223 2924 2476 2281 3977 2123 3718 3388 1263 326 1205 1967 2102 765 1740 1689 77 3555 2368 2335 1171 674 1709 942 2819 2937 3947 2629 3602 2812 570 2195 201 3888 2981 3696 861 59 2236 1732 1848 741 1817 1328 1798 1085 376 3633 485 1221 605 835 3460 388 1196 1141 170 709 1580 554 2208 3364 4055 2063 2819 3842 3921 1729 2649 1979 727 2099 3288 1298 26 4088 3165 640 380 2916 333 3111 2980 955 1728 2534 179 729 1027 3506 3965 2821 2588 714 78 688 2281 226 3144 2949 398 538 2878 2114 1956 4044 3128 3418 1755 1755 717 741 1855 161 2531 2370 2014 1541 1685 2520 2243 2266 2302 754 2756 911 2572 467 1410 3905 593 2797 385 2237 3069 3475 1233 899 3205 832 2580 625 1876 2701 175 2578 2888 2082 2211 832 1828 3890 2345 645 2863 1696 488 1351 665 3230 911 356 593 992 3004 2357 2018 955 2097 3630 2563 3111 77 3114 2048 2357 2886 1441 1608 1823 2719 1852 2029 1023 1581 2338 3557 3351 4082 927 2886 1651 3527 1075 3422 1651 1212 2215 796 749 3753 717 4081 916 981 1685 161 161 2068 1404 3651 2256 1736 3602 1855",
}
TUNE = {"kavya": {"repeat_penalty": 1.1, "top_k": 20}}  # calmer: fewer slips such as "Wonder-wander"
OPTIONS = {"num_ctx": 2048, "top_p": 0.9, "repeat_penalty": 1.05, "stop": ["<custom_token_2>", "<custom_token_6>"]}
FRAME = 2048  # sound samples at 24 kHz for each group of 7 codes
BEFORE, AFTER = 6, 3  # groups decoded again on both sides, so the pieces join without a click
gain = {s: 1.0 for s in SPEAKERS}
latest, lock = [0], threading.Lock()
_snac = []


def _ask(voice, text):
    return f"<custom_token_3><spk_{voice}> {text}<custom_token_4><custom_token_5><custom_token_1>"


HEAD = {v: _ask(v, SAID[v]) + "".join(f"<custom_token_{int(c) + 10 + i % 7 * 4096}>" for i, c in enumerate(codes.split())) + "<custom_token_2><custom_token_6>"
        for v, codes in CODES.items()}


def _sound(groups):
    """Codes to 16 kHz sound."""
    import torch
    import torchaudio.functional as F
    if not _snac:
        from snac import SNAC
        _snac.append(SNAC.from_pretrained("hubertsiuzdak/snac_24khz").cuda().eval())
    layers = [[g[0] for g in groups], [x for g in groups for x in (g[1], g[4])], [x for g in groups for x in (g[2], g[3], g[5], g[6])]]
    with torch.inference_mode():
        y = _snac[0].decode([torch.tensor(v).cuda()[None] for v in layers]).squeeze().float()
        y = F.resample(F.highpass_biquad(y, 24000, 80.0), 24000, 16000, lowpass_filter_width=32, rolloff=0.95)
    return y.cpu().numpy()


def stream(text, voice):
    """Gives her voice in pieces: 16-bit sound at 16 kHz. A newer sentence stops an older one (one call at a time)."""
    text = re.sub(r"^Investor", "investor", text.strip())  # with a capital first letter this word comes out wrong
    text = re.sub(r"\bI am Genie\b", "This is Genie", text)  # "I am Genie, an AI genie" comes out as "I am G, an AIG"
    if re.search(r"[\u0900-\u097F]", text):  # Hindi
        # "ऐप" and even "app" come out like "आप" (you); "एप्लीकेशन" (application) is always heard right
        text = re.sub(r"(?<![\u0900-\u097FA-Za-z])(ऐप्स|एप्स|apps)(?![\u0900-\u097FA-Za-z])", "एप्लीकेशन्स", text)
        text = re.sub(r"(?<![\u0900-\u097FA-Za-z])(ऐप|एप|एप्प|app|App)(?![\u0900-\u097FA-Za-z])", "एप्लीकेशन", text)
        text = re.sub(r"(?<=[\u0900-\u097F])-(?=[\u0900-\u097F])", " ", text)  # "आस-पास" was mumbled; "आस पास" is clear
        # the name in English letters came out as "Tears Grove" or "PS Glow" in Hindi sentences; in Hindi letters it is heard right
        for en, hi in (("Peers Global Unity", "पीयर्स ग्लोबल यूनिटी"), ("Peers Global", "पीयर्स ग्लोबल"), ("Peers", "पीयर्स"), ("Peer", "पीयर")):
            text = re.sub(rf"(?<![A-Za-z]){en}(?![A-Za-z])", hi, text)
    with lock:
        latest[0] += 1
        me = latest[0]
    body = {"model": MODEL, "raw": True, "stream": True, "keep_alive": -1, "prompt": HEAD[voice] + _ask(voice, text),
            "options": {**OPTIONS, **TUNE.get(voice, {}), "seed": SPEAKERS[voice][0], "temperature": SPEAKERS[voice][1],
                        "num_predict": min(1350, int(82 * (len(text) / 11 + 1.5)))}}  # no long mumbling after a short sentence
    groups, codes, done = [], [], 0

    def piece(upto, end):
        first = max(0, done - BEFORE)
        y = _sound(groups[first:end])[(done - first) * FRAME * 2 // 3:(upto - first) * FRAME * 2 // 3] * gain[voice]
        over = np.abs(y) > 0.6  # round off only the highest peaks
        y[over] = np.sign(y[over]) * (0.6 + 0.35 * np.tanh((np.abs(y[over]) - 0.6) / 0.35))
        return (y * 32767).astype("<i2").tobytes()

    q = urllib.request.Request("http://127.0.0.1:11434/api/generate", json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(q, timeout=60) as r:
        for line in r:
            if latest[0] != me:
                return
            for n in re.findall(r"<custom_token_(\d+)>", json.loads(line).get("response", "")):
                c = int(n) - 10 - len(codes) * 4096
                if not 0 <= c < 4096:
                    continue
                codes.append(c)
                if len(codes) == 7:
                    groups.append(codes)
                    codes = []
            step = 3  # groups are sent in threes, which is a whole number of samples at 16 kHz
            if len(groups) - done >= step + AFTER:
                yield piece(done + step, done + step + AFTER)
                done += step
    if not groups:
        raise RuntimeError("Veena made no sound")
    if len(groups) > done:
        yield piece(len(groups), len(groups))


def warm():
    """Loads everything, and sets every voice to the same loudness."""
    for s in SPEAKERS:
        x = np.frombuffer(b"".join(stream("Hello, this is a call from Peers Global. How can I help you today?", s)), "<i2").astype(np.float32) / 32768
        level = np.sqrt((x[:len(x) // 320 * 320].reshape(-1, 320) ** 2).mean(1) + 1e-12)
        gain[s] *= float(np.clip(0.2 / np.sqrt((level[level > level.max() * 0.1] ** 2).mean()), 0.3, 6))
