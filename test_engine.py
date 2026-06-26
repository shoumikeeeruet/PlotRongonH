from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health() -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_analysis_for_stable_second_order_system() -> None:
    response = client.post(
        "/api/v1/analyze",
        json={
            "name": "Stable plant",
            "numerator": [1],
            "denominator": [1, 3, 2],
            "gain": 1,
            "settings": {
                "frequency_points": 120,
                "time_points": 120,
                "root_locus_points": 60,
            },
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["stability"]["status"] == "Stable"
    assert len(body["bode"]["omega"]) == 120
    assert len(body["root_locus"]["branches"]) == 2


def test_zpk_conversion_requires_conjugates() -> None:
    response = client.post(
        "/api/v1/zpk-to-tf",
        json={"zeros": [], "poles": [{"real": -1, "imag": 2}], "gain": 1},
    )
    assert response.status_code == 422
