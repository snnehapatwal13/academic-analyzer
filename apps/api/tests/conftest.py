import pytest
from sqlalchemy.orm import Session

from app.db import init_db, make_engine


@pytest.fixture()
def session():
    engine = init_db(make_engine("sqlite://"))
    with Session(engine) as s:
        yield s
