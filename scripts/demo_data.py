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
FINAL_EXAMS = [("M-FINAL", "Yearly", "Mathematics", "Maths Yearly", date(2027, 3, 1)),
               ("S-FINAL", "Yearly", "Science", "Science Yearly", date(2027, 3, 3))]  # unpublished: prediction target

TYPE_WEIGHT = {"Class test": 1.0, "Half Yearly": 2.0, "Pre-board": 3.0}

# topic -> max marks per assessment (Surface Areas & Volumes / Light etc. not assessed on purpose)
MATHS_MAX = {"Polynomials": 6, "Quadratic Equations": 6, "Arithmetic Progressions": 6, "Circles": 9,
             "Triangles": 9, "Coordinate Geometry": 9, "Probability": 9, "Statistics": 2}
SCIENCE_MAX = {"Electricity": 5, "Light": 5, "Acids, Bases & Salts": 5, "Chemical Reactions": 5,
               "Heredity": 5, "Life Processes": 5}

A_MATHS_PCT = [52, 58, 64, 69, 72]
A_MATHS_BASE = {"Polynomials": 84, "Quadratic Equations": 84, "Arithmetic Progressions": 84, "Circles": 58,
                "Triangles": 62, "Coordinate Geometry": 63, "Probability": 42, "Statistics": 62}
A_SCIENCE_PCT = [182 / 3, 185 / 3, 188 / 3]
A_SCIENCE_BASE = {"Electricity": 45, "Light": 64, "Acids, Bases & Salts": 65, "Chemical Reactions": 64,
                  "Heredity": 67, "Life Processes": 67}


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
    return {"Mathematics": maths, "Science": science}


def _random_pcts(rng: random.Random) -> Dict[str, Dict[str, List[float]]]:
    ability = rng.gauss(66, 14)
    out = {}
    for subject, exams, maxes in (("Mathematics", MATHS_EXAMS, MATHS_MAX), ("Science", SCIENCE_EXAMS, SCIENCE_MAX)):
        offset, slope = rng.gauss(0, 6), rng.uniform(-3, 4)
        mid = (len(exams) - 1) / 2
        topics = {}
        for t in maxes:
            toff = rng.gauss(0, 9)
            topics[t] = [min(100.0, max(0.0, ability + offset + toff + slope * (i - mid) + rng.gauss(0, 3)))
                         for i in range(len(exams))]
        out[subject] = topics
    return out


def build_rows(n_random: int = 30, seed: int = 42) -> Dict[str, List[dict]]:
    rng = random.Random(seed)
    students = [{"erp_student_ref": "STU-A", "name": "Student A", "admission_no": "A-001"}]
    pcts = {"STU-A": student_a_pcts()}
    for i in range(1, n_random + 1):
        ref = f"STU-{i:03d}"
        students.append({"erp_student_ref": ref, "name": f"Student {i:03d}", "admission_no": f"D-{i:03d}"})
        pcts[ref] = _random_pcts(rng)
    enrolments = [{"erp_student_ref": s["erp_student_ref"], "grade": GRADE, "section": "A" if i % 2 == 0 else "B",
                   "academic_year": YEAR, "status": "active"} for i, s in enumerate(students)]
    exams, marks = [], []
    for subject, exam_list, maxes in (("Mathematics", MATHS_EXAMS, MATHS_MAX), ("Science", SCIENCE_EXAMS, SCIENCE_MAX)):
        for i, (ref, typ, title, d) in enumerate(exam_list):
            exams.append({"erp_exam_ref": ref, "grade": GRADE, "academic_year": YEAR, "subject": subject,
                          "type": typ, "title": title, "date": d.isoformat(), "max_marks": sum(maxes.values()),
                          "published": "true"})
            for s in students:
                ref_s = s["erp_student_ref"]
                absent = ref_s != "STU-A" and rng.random() < 0.03
                for topic, mx in maxes.items():
                    got = pcts[ref_s][subject][topic][i] / 100 * mx
                    got = round(got, 6) if ref_s == "STU-A" else round(round(got * 2) / 2, 1)
                    marks.append({"erp_exam_ref": ref, "erp_student_ref": ref_s, "topic": topic,
                                  "marks_obtained": 0 if absent else min(got, mx), "max_marks": mx,
                                  "absent": "true" if absent else "false"})
    for ref, typ, subject, title, d in FINAL_EXAMS:
        exams.append({"erp_exam_ref": ref, "grade": GRADE, "academic_year": YEAR, "subject": subject, "type": typ,
                      "title": title, "date": d.isoformat(), "max_marks": 100, "published": "false"})
    return {"students": students, "enrolments": enrolments, "exams": exams, "marks": marks}


def write_csvs(directory: Path | str, rows: Dict[str, List[dict]]) -> None:
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    for name, data in rows.items():
        with open(directory / f"{name}.csv", "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(data[0].keys()))
            w.writeheader()
            w.writerows(data)
