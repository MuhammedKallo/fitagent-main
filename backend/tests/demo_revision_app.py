"""TEST ONLY: fake Groq dependency for the explicit --revision-test browser smoke.

Never used by backend.app.main or normal startup. No live model claim is made.
"""
from backend.app.main import create_app
from backend.app.groq_client import get_groq_client
from backend.tests.test_revisions import FakeRevision

app = create_app()
app.dependency_overrides[get_groq_client] = lambda: FakeRevision()
