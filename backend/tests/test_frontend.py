def test_api_health_endpoint_remains_available(client):
    """Verify FastAPI /api/health endpoint remains mounted and healthy."""
    response = client.get("/api/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "healthy"


def test_legacy_static_assets_not_served_by_backend(client):
    """Verify legacy HTML/CSS/JS routes are no longer served by FastAPI."""
    assert client.get("/css/style.css").status_code == 404
    assert client.get("/js/app.js").status_code == 404


def test_api_auth_boundary_enforced_without_legacy_frontend(client):
    """Verify protected API endpoints enforce authentication independently of frontend serving."""
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/assignments").status_code == 401
