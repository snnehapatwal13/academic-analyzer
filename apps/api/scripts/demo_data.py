"""Deterministic demo data standing in for the myMschool ERP.

Student A is constructed so the PRD's worked examples come out exactly:
  Maths    assessments 52,58,64,69,72 (weights 1,1,2,1,3) -> H 65.375, R 68.83, slope +5.1, SD 0.9
           Probability 42 (flat/stable), Circles 58 (declining), Algebra 84, Geometry 61, coverage 85%
  Science  assessments 60.67,61.67,62.67 (weights 1,2,3) -> H=R=62, slope +1 (Stable), SD 0, coverage 69%
           Electricity 45 (flat), Biology 67 -> P 63, range 56-70
Topic % is built as base + per-assessment offsets whose weighted mean is zero, so every topic's
weighted % equals its base while each assessment's total equals the target above.
"""
from __future__ import annotations

import csv
import random
from datetime import date
from pathlib import Path
from typing import Dict, List

GRADE, YEAR = 10, "2026-27"

# (erp_exam_ref, assessment type, title, date)
MATHS_EXAMS = [("M-CT1", "Class test", "Maths Class Test 1", date(2026, 7, 15)),
               ("M-CT2", "Class test", "Maths Class Test 2", date(2026, 8, 12)),
               ("M-HY", "Half Yearly", "Maths Half Yearly", date(2026, 9, 20)),
               ("M-CT3", "Class test", "Maths Class Test 3", date(2026, 10, 8)),
               ("M-PB", "Pre-board", "Maths Pre-board", date(2026, 11, 20))]
SCIENCE_EXAMS = [("S-CT1", "Class test", "Science Class Test 1", date(2026, 7, 20)),
                 ("S-HY", "Half Yearly", "Science Half Yearly", date(2026, 9, 22)),
                 ("S-PB", "Pre-board", "Science Pre-board", date(2026, 11, 22))]
ENGLISH_EXAMS = [("E-CT1", "Class test", "English Class Test 1", date(2026, 7, 18)),
                 ("E-CT2", "Class test", "English Class Test 2", date(2026, 8, 14)),
                 ("E-PT1", "PT1", "English Periodic Test 1", date(2026, 8, 28)),
                 ("E-HY", "Half Yearly", "English Half Yearly", date(2026, 9, 22)),
                 ("E-PT2", "PT2", "English Periodic Test 2", date(2026, 11, 20)),
                 ("E-PB", "Pre-board", "English Pre-board", date(2027, 1, 7))]
SST_EXAMS = [("T-CT1", "Class test", "Social Science Class Test 1", date(2026, 7, 22)),
             ("T-PT1", "PT1", "Social Science Periodic Test 1", date(2026, 8, 29)),
             ("T-HY", "Half Yearly", "Social Science Half Yearly", date(2026, 9, 24)),
             ("T-PT2", "PT2", "Social Science Periodic Test 2", date(2026, 11, 21)),
             ("T-PB", "Pre-board", "Social Science Pre-board", date(2027, 1, 10))]
FINAL_EXAMS = [("M-FINAL", "Yearly", "Mathematics", "Maths Yearly", date(2027, 3, 1)),
               ("S-FINAL", "Yearly", "Science", "Science Yearly", date(2027, 3, 3)),
               ("E-FINAL", "Yearly", "English", "English Yearly", date(2027, 3, 5)),
               ("T-FINAL", "Yearly", "Social Science", "Social Science Yearly", date(2027, 3, 8))]  # unpublished: prediction target

TYPE_WEIGHT = {"Class test": 1.0, "PT1": 1.5, "PT2": 1.5, "Half Yearly": 2.0, "Pre-board": 3.0}

# topic -> max marks per assessment (Surface Areas & Volumes / Light etc. not assessed on purpose)
MATHS_MAX = {"Polynomials": 6, "Quadratic Equations": 6, "Arithmetic Progressions": 6, "Circles": 9,
             "Triangles": 9, "Coordinate Geometry": 9, "Probability": 9, "Statistics": 2}
SCIENCE_MAX = {"Electricity": 5, "Light": 5, "Acids, Bases & Salts": 5, "Chemical Reactions": 5,
               "Heredity": 5, "Life Processes": 5}
ENGLISH_MAX = {"Comprehension": 5, "Unseen Passage": 5, "Letter Writing": 5, "Essay": 5, "Prose": 5, "Poetry": 5}   # Integrated Grammar untested
SST_MAX = {"Nationalism in India": 5, "Rise of Nationalism in Europe": 5, "Resources & Development": 5, "Water Resources": 5,
           "Power Sharing": 5, "Federalism": 5, "Development": 5, "Money & Credit": 5}                              # Print Culture, Agriculture, Globalisation untested

# subject -> (exam list, topic max marks); order is the order subjects appear everywhere
SUBJECTS = {"Mathematics": (MATHS_EXAMS, MATHS_MAX), "Science": (SCIENCE_EXAMS, SCIENCE_MAX),
            "English": (ENGLISH_EXAMS, ENGLISH_MAX), "Social Science": (SST_EXAMS, SST_MAX)}
# the classmates of the demo class (the artifact's names); ability, trend per assessment, noise, optional absence "Subject:index"
PROFILES = [("Ishita Verma", 84, 1, 2), ("Rohan Gupta", 50, -2.6, 2), ("Neha Iyer", 70, 2.6, 2), ("Kabir Nair", 60, -0.5, 9),
            ("Ananya Rao", 91, 0.3, 1.5), ("Vihaan Mehta", 36, 0, 2), ("Diya Kapoor", 66, 0.2, 2), ("Arjun Patel", 79, -3, 2),
            ("Sara Khan", 61, 3, 2), ("Reyansh Joshi", 53, 1, 2), ("Meera Pillai", 81, 0.4, 2)]

A_MATHS_PCT = [52, 58, 64, 69, 72]
A_MATHS_BASE = {"Polynomials": 84, "Quadratic Equations": 84, "Arithmetic Progressions": 84, "Circles": 58,
                "Triangles": 62, "Coordinate Geometry": 63, "Probability": 42, "Statistics": 62}
A_SCIENCE_PCT = [182 / 3, 185 / 3, 188 / 3]
A_SCIENCE_BASE = {"Electricity": 45, "Light": 64, "Acids, Bases & Salts": 65, "Chemical Reactions": 64,
                  "Heredity": 67, "Life Processes": 67}


A_ENGLISH_PCT = [73, 79, 75, 81, 79, 81]            # weights 1,1,1.5,2,1.5,3 -> H 78.8, R 80.5, slope +1.3, SD 2.0, coverage 84%
A_ENGLISH_BASE = {"Comprehension": 88, "Unseen Passage": 84, "Letter Writing": 74, "Essay": 72, "Prose": 78}          # Poetry fills the mean
A_SST_PCT = [61, 70, 66, 74, 74]                    # weights 1,1.5,2,1.5,3 -> H 70.1, R 71.5, slope +3.0, coverage 75%
A_SST_BASE = {"Nationalism in India": 72, "Rise of Nationalism in Europe": 73, "Resources & Development": 66, "Water Resources": 65,
              "Power Sharing": 71, "Federalism": 70, "Development": 70}                                               # Money & Credit fills the mean


def _fill_last(base: Dict[str, float], last: str, targets: List[float], weights: List[float], n_topics: int) -> Dict[str, float]:
    """Add the final topic's base so that the mean of all bases equals the weighted mean H of the assessment targets."""
    H = sum(w * a for w, a in zip(weights, targets)) / sum(weights)
    out = dict(base)
    out[last] = n_topics * H - sum(base.values())
    return out


def _topic_pcts(targets: List[float], weights: List[float], max_marks: Dict[str, float], base: Dict[str, float],
                shaped: Dict[str, List[float]], spread: List[str]) -> Dict[str, List[float]]:
    """Per-topic % per assessment so assessment totals hit `targets` and weighted topic % equals base."""
    M = sum(max_marks.values())
    B = sum(max_marks[t] * base[t] for t in base) / M
    wmean = sum(w * a for w, a in zip(weights, targets)) / sum(weights)
    assert abs(wmean - B) < 1e-9, f"targets weighted mean {wmean} != topic base mean {B}"
    spread_m = sum(max_marks[t] for t in spread)
    out: Dict[str, List[float]] = {}
    for t in base:
        out[t] = []
    for i, target in enumerate(targets):
        d = target - B
        for t in base:
            e = shaped.get(t, [0.0] * len(targets))[i]
            if t in spread:
                e += M * d / spread_m
            out[t].append(base[t] + e)
    return out


def student_a_pcts() -> Dict[str, Dict[str, List[float]]]:
    w_m = [TYPE_WEIGHT[e[1]] for e in MATHS_EXAMS]
    xbar = sum(w * x for w, x in zip(w_m, range(5))) / sum(w_m)
    circles_e = [-3.0 * (x - xbar) for x in range(5)]  # declining, slope -3, weighted mean 0
    shaped = {"Circles": circles_e, "Triangles": [-e for e in circles_e]}  # equal max marks -> cancels
    spread = ["Polynomials", "Quadratic Equations", "Arithmetic Progressions", "Coordinate Geometry", "Statistics"]
    maths = _topic_pcts(A_MATHS_PCT, w_m, MATHS_MAX, A_MATHS_BASE, shaped, spread)
    w_s = [TYPE_WEIGHT[e[1]] for e in SCIENCE_EXAMS]
    science = _topic_pcts(A_SCIENCE_PCT, w_s, SCIENCE_MAX, A_SCIENCE_BASE, {},
                          [t for t in SCIENCE_MAX if t != "Electricity"])
    w_e = [TYPE_WEIGHT[e[1]] for e in ENGLISH_EXAMS]
    eng_base = _fill_last(A_ENGLISH_BASE, "Poetry", A_ENGLISH_PCT, w_e, len(ENGLISH_MAX))
    english = _topic_pcts(A_ENGLISH_PCT, w_e, ENGLISH_MAX, eng_base, {}, list(ENGLISH_MAX))
    w_t = [TYPE_WEIGHT[e[1]] for e in SST_EXAMS]
    sst_base = _fill_last(A_SST_BASE, "Money & Credit", A_SST_PCT, w_t, len(SST_MAX))
    sst = _topic_pcts(A_SST_PCT, w_t, SST_MAX, sst_base, {}, list(SST_MAX))
    return {"Mathematics": maths, "Science": science, "English": english, "Social Science": sst}


def _random_pcts(rng: random.Random, ability: float, slope_per: float, noise: float) -> Dict[str, Dict[str, List[float]]]:
    out = {}
    for subject, (exams, maxes) in SUBJECTS.items():
        offset = rng.gauss(0, 4)
        mid = (len(exams) - 1) / 2
        topics = {}
        for t in maxes:
            toff = rng.gauss(0, 9)
            topics[t] = [min(100.0, max(0.0, ability + offset + toff + slope_per * (i - mid) + rng.gauss(0, 3))) for i in range(len(exams))]
        out[subject] = topics
    return out


OTHER_NAMES = ["Aditi Sen", "Yash Malhotra", "Tara Nambiar", "Nikhil Bose", "Zoya Ansari", "Dev Chawla", "Pooja Reddy", "Samir Das",
               "Ira Kulkarni", "Rahul Menon", "Naina Shah", "Kunal Bhatt"]


def build_rows(n_random: int = 11, seed: int = 42, grade: int = GRADE) -> Dict[str, List[dict]]:
    """Class 10 has Student A and the artifact's named classmates. Other grades get generated students; their ERP references
    carry a G<grade>- prefix so exam and student references never clash across classes."""
    rng = random.Random(seed if grade == GRADE else seed + grade)
    pre = "" if grade == GRADE else "G%d-" % grade
    students: List[dict] = []
    pcts: Dict[str, dict] = {}
    if grade == GRADE:
        students.append({"erp_student_ref": "STU-A", "name": "Student A", "admission_no": "MMS/2026/1001"})
        pcts["STU-A"] = student_a_pcts()
    for i in range(1, n_random + 1):
        ref = "%sSTU-%03d" % (pre, i)
        if grade == GRADE and i <= len(PROFILES):
            name, ability, slope_per, noise = PROFILES[i - 1]
        elif grade == GRADE:
            name, ability, slope_per, noise = "Student %03d" % i, rng.gauss(66, 14), rng.uniform(-3, 4), 2.0
        else:
            name, ability, slope_per, noise = OTHER_NAMES[(i - 1) % len(OTHER_NAMES)], rng.gauss(66, 14), rng.uniform(-3, 4), 2.0
        adm = "MMS/2026/%d" % (1001 + i) if grade == GRADE else "MMS/2026/%d" % (grade * 1000 + i)
        students.append({"erp_student_ref": ref, "name": name, "admission_no": adm})
        pcts[ref] = _random_pcts(rng, ability, slope_per, noise)
    enrolments = [{"erp_student_ref": s_["erp_student_ref"], "grade": grade, "section": "A", "academic_year": YEAR, "status": "active"} for s_ in students]
    exams, marks = [], []
    for subject, (exam_list, maxes) in SUBJECTS.items():
        for i, (ref0, typ, title, d) in enumerate(exam_list):
            ref = pre + ref0
            exams.append({"erp_exam_ref": ref, "grade": grade, "academic_year": YEAR, "subject": subject, "type": typ, "title": title,
                          "date": d.isoformat(), "max_marks": sum(maxes.values()), "published": "true"})
            for s_ in students:
                ref_s = s_["erp_student_ref"]
                absent = ref_s != "STU-A" and rng.random() < 0.03
                for topic, mx in maxes.items():
                    got = pcts[ref_s][subject][topic][i] / 100 * mx
                    got = round(got, 6) if ref_s == "STU-A" else round(round(got * 2) / 2, 1)
                    marks.append({"erp_exam_ref": ref, "erp_student_ref": ref_s, "topic": topic, "marks_obtained": 0 if absent else min(got, mx),
                                  "max_marks": mx, "absent": "true" if absent else "false"})
    for ref0, typ, subject, title, d in FINAL_EXAMS:
        exams.append({"erp_exam_ref": pre + ref0, "grade": grade, "academic_year": YEAR, "subject": subject, "type": typ,
                      "title": title, "date": d.isoformat(), "max_marks": 100, "published": "false"})
    return {"students": students, "enrolments": enrolments, "exams": exams, "marks": marks}


def merge_rows(*parts: Dict[str, List[dict]]) -> Dict[str, List[dict]]:
    return {k: [r for p in parts for r in p[k]] for k in ("students", "enrolments", "exams", "marks")}


def write_csvs(directory: Path | str, rows: Dict[str, List[dict]]) -> None:
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    for name, data in rows.items():
        with open(directory / f"{name}.csv", "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(data[0].keys()))
            w.writeheader()
            w.writerows(data)
