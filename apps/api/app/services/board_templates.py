"""Board templates (CBSE, ICSE, IGCSE, state) that each school clones and edits.

Structure: board -> grade -> subject -> domain -> [(topic, exam_weight)].
Topic exam weights per subject sum to 1.0 (share of the final paper).
IGCSE and STATE are seeded as editable copies of the CBSE Class 10 structure; schools
are expected to adjust them.
"""
from __future__ import annotations

import copy
from datetime import date
from typing import Dict, List, Tuple

from sqlalchemy.orm import Session

from app.config import load_config, seed_assessment_types
from app.models import Class, Domain, School, Subject, Topic

Template = Dict[str, Dict[str, List[Tuple[str, float]]]]  # subject -> domain -> topics

_CBSE_10: Template = {
    "Mathematics": {
        "Algebra": [("Polynomials", 0.10), ("Quadratic Equations", 0.10), ("Arithmetic Progressions", 0.08)],
        "Geometry": [("Circles", 0.15), ("Triangles", 0.12), ("Coordinate Geometry", 0.08)],
        "Statistics & Probability": [("Probability", 0.10), ("Statistics", 0.12)],
        "Mensuration": [("Surface Areas & Volumes", 0.15)],
    },
    "Science": {
        "Physics": [("Electricity", 0.12), ("Light", 0.10), ("Magnetic Effects", 0.08)],
        "Chemistry": [("Acids, Bases & Salts", 0.12), ("Chemical Reactions", 0.12), ("Carbon Compounds", 0.11)],
        "Biology": [("Heredity", 0.10), ("Life Processes", 0.13), ("Control & Coordination", 0.12)],
    },
}

_CBSE_10["English"] = {
    "English Reading": [("Comprehension", 0.15), ("Unseen Passage", 0.12)],
    "English Writing": [("Letter Writing", 0.14), ("Essay", 0.14)],
    "Literature": [("Prose", 0.15), ("Poetry", 0.14)],
    "Grammar": [("Integrated Grammar", 0.16)],
}
_CBSE_10["Social Science"] = {
    "History": [("Nationalism in India", 0.12), ("Rise of Nationalism in Europe", 0.10), ("Print Culture", 0.05)],
    "Geography": [("Resources & Development", 0.10), ("Water Resources", 0.08), ("Agriculture", 0.10)],
    "Civics": [("Power Sharing", 0.10), ("Federalism", 0.10)],
    "Economics": [("Development", 0.10), ("Money & Credit", 0.05), ("Globalisation", 0.10)],
}

_ICSE_10: Template = {  # ICSE splits Science into three subjects
    "Mathematics": copy.deepcopy(_CBSE_10["Mathematics"]),
    "Physics": {"Electricity & Magnetism": [("Current Electricity", 0.40), ("Electromagnetism", 0.30)],
                "Light": [("Refraction", 0.30)]},
    "Chemistry": {"Physical Chemistry": [("Mole Concept", 0.35), ("Electrolysis", 0.25)],
                  "Organic Chemistry": [("Hydrocarbons", 0.40)]},
    "Biology": {"Life Sciences": [("Genetics", 0.40), ("Circulation", 0.30), ("Reproduction", 0.30)]},
}

TEMPLATES: Dict[str, Dict[int, Template]] = {
    "CBSE": {10: _CBSE_10, 9: copy.deepcopy(_CBSE_10)},      # Class 9 starts as a copy of the Class 10 structure; the school edits it
    "ICSE": {10: _ICSE_10},
    "IGCSE": {10: copy.deepcopy(_CBSE_10)},
    "STATE": {10: copy.deepcopy(_CBSE_10)},
}

SUBJECT_FINAL_MAX = {"Mathematics": 100, "Science": 100, "English": 100, "Social Science": 100, "Physics": 50, "Chemistry": 50, "Biology": 50}


def list_boards() -> List[str]:
    return sorted(TEMPLATES)


def clone_template_to_school(session: Session, school_id: int, board: str, grade: int = 10,
                             academic_year: str = "2026-27", school_name: str = "Demo School") -> Class:
    """Copy a board template into a school's own rows (school edits its copy, never the template)."""
    board = board.upper()
    template = TEMPLATES.get(board, {}).get(grade)
    if template is None:
        raise ValueError(f"no template for board={board} grade={grade}")
    if session.get(School, school_id) is None:
        session.add(School(school_id=school_id, name=school_name, board=board,
                           academic_year_start=date(2026, 4, 1)))
        session.flush()
    from app.services.academics import ensure_academic_year
    ensure_academic_year(session, school_id, academic_year)
    cls = Class(school_id=school_id, grade=grade, academic_year=academic_year)
    session.add(cls)
    session.flush()
    for subject_name, domains in template.items():
        subj = Subject(school_id=school_id, class_id=cls.class_id, name=subject_name,
                       board_code=f"{board}-{subject_name[:4].upper()}",
                       final_max_marks=SUBJECT_FINAL_MAX.get(subject_name, 100))
        session.add(subj)
        session.flush()
        for order, (domain_name, topics) in enumerate(domains.items()):
            dom = Domain(school_id=school_id, subject_id=subj.subject_id, name=domain_name, display_order=order)
            session.add(dom)
            session.flush()
            for topic_name, weight in topics:
                session.add(Topic(school_id=school_id, domain_id=dom.domain_id, name=topic_name,
                                  exam_weight=weight))
    seed_assessment_types(session, school_id)
    load_config(session, school_id)  # creates config v1 with PRD defaults
    session.flush()
    return cls
